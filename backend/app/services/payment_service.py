"""Pix online: criar cobrança, sincronizar status com o gateway e expirar.

Três caminhos levam à confirmação, todos passam por sync_charge():
    1. Webhook do gateway                      (instantâneo, produção)
    2. Polling da tela de acompanhamento       (fallback se o webhook falhar)
    3. Botão "simular pagamento" no painel     (só PAYMENT_PROVIDER=fake)
sync_charge é idempotente: chamar duas vezes com o mesmo pagamento não faz nada na segunda.
"""

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core import events
from app.core.config import settings
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.payment import PixCharge, PixChargeStatus
from app.payments import get_gateway
from app.payments.base import PaymentGateway
from app.services.order_state import apply_transition

logger = logging.getLogger(__name__)

PIX_EXPIRED_REASON = "Pagamento Pix não confirmado a tempo"
# Intervalo mínimo entre consultas ao gateway disparadas pelo polling do cliente
_MIN_RECHECK = timedelta(seconds=8)


class PaymentService:
    def __init__(self, session: AsyncSession, gateway: PaymentGateway | None = None) -> None:
        self.session = session
        self.gateway = gateway or get_gateway()

    async def create_charge(self, order: Order, *, payer_email: str, payer_name: str) -> PixCharge:
        expires_at = datetime.now(UTC) + timedelta(minutes=settings.PIX_EXPIRATION_MINUTES)
        created = await self.gateway.create_pix(
            idempotency_key=f"order-{order.id}-{len(order.pix_charges)}",
            external_reference=str(order.id),
            amount=order.total,
            description=f"Pedido #{order.code}",
            payer_email=payer_email,
            payer_name=payer_name,
            expires_at=expires_at,
        )
        charge = PixCharge(
            provider=self.gateway.name,
            provider_payment_id=created.provider_payment_id,
            amount=order.total,
            status=PixChargeStatus.PENDING,
            qr_code=created.qr_code,
            qr_code_base64=created.qr_code_base64,
            expires_at=created.expires_at,
            raw_last_status=created.raw,
        )
        order.pix_charges.append(charge)
        await self.session.flush()
        return charge

    async def _load_charge(self, provider_payment_id: str) -> PixCharge | None:
        stmt = (
            select(PixCharge)
            .where(PixCharge.provider_payment_id == provider_payment_id)
            .options(
                selectinload(PixCharge.order).selectinload(Order.items),
                selectinload(PixCharge.order).selectinload(Order.history),
                selectinload(PixCharge.order).selectinload(Order.pix_charges),
            )
            .with_for_update(of=PixCharge)
        )
        charge = (await self.session.execute(stmt)).scalar_one_or_none()
        if charge is not None:
            # Quem esperou a trava precisa ver o que o outro gravou; sem isto a sessão
            # reaproveita os dados antigos e tenta confirmar o mesmo Pix duas vezes.
            await self.session.refresh(charge, ["status", "raw_last_status"])
            await self.session.refresh(charge.order, ["status", "payment_status", "cancel_reason", "version"])
        return charge

    async def sync_charge(self, provider_payment_id: str) -> PixCharge | None:
        """Pergunta ao gateway o status real e aplica no pedido. Idempotente."""
        charge = await self._load_charge(provider_payment_id)
        if charge is None:
            logger.info("Pagamento %s desconhecido — ignorado", provider_payment_id)
            return None
        if charge.status in (PixChargeStatus.PAID, PixChargeStatus.REFUNDED):
            return charge

        status = await self.gateway.fetch_status(provider_payment_id)
        charge.raw_last_status = {**status.raw, "checked_at": datetime.now(UTC).isoformat()}
        order = charge.order

        if status.state == "paid":
            if status.amount is not None and status.amount != charge.amount:
                logger.error(
                    "Pix %s pago com valor divergente (%s ≠ %s) — pedido NÃO confirmado",
                    provider_payment_id, status.amount, charge.amount,
                )
                return charge
            if status.external_reference and status.external_reference != str(order.id):
                logger.error("Pix %s com external_reference de outro pedido — ignorado", provider_payment_id)
                return charge

            charge.status = PixChargeStatus.PAID
            charge.paid_at = datetime.now(UTC)
            order.payment_status = PaymentStatus.PAID

            if order.status == OrderStatus.AWAITING_PAYMENT:
                apply_transition(order, OrderStatus.RECEIVED, note="Pix confirmado")
                await events.publish(self.session, "order.created", order_id=str(order.id), code=order.code)
            elif order.status == OrderStatus.CANCELLED and order.cancel_reason == PIX_EXPIRED_REASON:
                # Cliente pagou depois do prazo: o pedido volta pra fila e a loja decide
                # se faz ou se cancela e estorna. Nunca descartamos dinheiro recebido em silêncio.
                order.cancel_reason = None
                order.cancelled_at = None
                apply_transition(order, OrderStatus.RECEIVED, note="Pix pago após o prazo — verificar", force=True)
                await events.publish(self.session, "order.created", order_id=str(order.id), code=order.code)
            else:
                await events.publish(self.session, "order.updated", order_id=str(order.id), code=order.code)

        elif status.state in ("cancelled", "expired"):
            charge.status = PixChargeStatus.EXPIRED if status.state == "expired" else PixChargeStatus.CANCELLED
        elif status.state == "refunded":
            charge.status = PixChargeStatus.REFUNDED
            order.payment_status = PaymentStatus.REFUNDED
            await events.publish(self.session, "order.updated", order_id=str(order.id), code=order.code)

        await self.session.flush()
        return charge

    async def maybe_sync_for_tracking(self, order: Order) -> None:
        """Chamado pelo polling do cliente — consulta o gateway no máximo a cada 8s."""
        if order.status != OrderStatus.AWAITING_PAYMENT:
            return
        pending = [c for c in order.pix_charges if c.status == PixChargeStatus.PENDING]
        if not pending:
            return
        charge = max(pending, key=lambda c: c.created_at)
        last = (charge.raw_last_status or {}).get("checked_at")
        if last and datetime.now(UTC) - datetime.fromisoformat(last) < _MIN_RECHECK:
            return
        try:
            await self.sync_charge(charge.provider_payment_id)
        except Exception:  # gateway fora do ar não pode derrubar a tela do cliente
            logger.warning("Falha ao consultar Pix %s no polling", charge.provider_payment_id, exc_info=True)

    async def expire_stale(self) -> int:
        """Cancela pedidos cujo Pix venceu. Roda a cada minuto (ver main.py)."""
        now = datetime.now(UTC)
        stmt = (
            select(Order)
            .where(Order.status == OrderStatus.AWAITING_PAYMENT)
            .options(selectinload(Order.pix_charges), selectinload(Order.history), selectinload(Order.items))
        )
        expired = 0
        for order in (await self.session.execute(stmt)).scalars():
            if not order.pix_charges or any(c.expires_at > now for c in order.pix_charges):
                continue
            # última chance: pode ter sido pago no último segundo e o webhook não chegou
            for c in list(order.pix_charges):
                if c.status == PixChargeStatus.PENDING:
                    try:
                        await self.sync_charge(c.provider_payment_id)
                    except Exception:
                        logger.warning("Falha ao consultar Pix %s na expiração", c.provider_payment_id, exc_info=True)
            if order.status != OrderStatus.AWAITING_PAYMENT:
                continue
            for c in order.pix_charges:
                if c.status == PixChargeStatus.PENDING:
                    c.status = PixChargeStatus.EXPIRED
            order.cancel_reason = PIX_EXPIRED_REASON
            apply_transition(order, OrderStatus.CANCELLED, note=PIX_EXPIRED_REASON)
            await events.publish(self.session, "order.updated", order_id=str(order.id), code=order.code)
            expired += 1
        await self.session.flush()
        return expired
