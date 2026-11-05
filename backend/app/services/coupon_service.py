"""
app/services/coupon_service.py

Cupons de desconto: CRUD do painel e validação no checkout.

Duas formas de validar, de propósito:
    - Cotação da sacola (preview): sem trava, sem telefone. Cupom inválido
      vira uma mensagem ao lado do campo, e a sacola continua funcionando.
    - Criação do pedido (apply): trava a linha do cupom com FOR UPDATE antes
      de contar os usos. Dois clientes disputando o último uso → o segundo
      espera o primeiro commitar, conta de novo e recebe "esgotou".
"""

from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.exc import StaleDataError

from app.core.exceptions import BusinessRuleError, ConflictError, NotFoundError, OptimisticLockError
from app.models.coupon import Coupon, CouponKind
from app.models.order import Order, OrderStatus
from app.schemas.coupon import CouponIn, CouponOut, CouponUpdate, normalize_code
from app.services.store_service import now_local

CENT = Decimal("0.01")


def _br_date(d: date) -> str:
    return d.strftime("%d/%m/%Y")


def _money(v: Decimal) -> str:
    return f"R$ {v:.2f}".replace(".", ",")


def compute_discount(coupon: Coupon, subtotal: Decimal) -> Decimal:
    """
    Desconto só sobre os itens. Nunca passa do subtotal: cupom de R$ 20 num
    pedido de R$ 15 dá R$ 15 — o cliente não "ganha troco" do cupom.
    Arredonda meio centavo para cima (ROUND_HALF_UP), como a calculadora do caixa.
    """
    if coupon.kind == CouponKind.PERCENT:
        raw = (subtotal * coupon.value / Decimal(100)).quantize(CENT, rounding=ROUND_HALF_UP)
    else:
        raw = coupon.value
    return min(raw, subtotal).quantize(CENT)


class CouponService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    # ── Contagem de usos ──────────────────────────────────────────────────────

    async def _count_uses(self, coupon_id: UUID, phone: str | None = None) -> int:
        stmt = select(func.count()).select_from(Order).where(
            Order.coupon_id == coupon_id, Order.status != OrderStatus.CANCELLED
        )
        if phone is not None:
            stmt = stmt.where(Order.customer_phone == phone)
        return (await self.session.execute(stmt)).scalar_one()

    # ── Validação ─────────────────────────────────────────────────────────────

    async def _find(self, code: str, *, lock: bool) -> Coupon:
        stmt = select(Coupon).where(Coupon.code == normalize_code(code), Coupon.deleted_at.is_(None))
        if lock:
            stmt = stmt.with_for_update()
        coupon = (await self.session.execute(stmt)).scalar_one_or_none()
        if coupon is None:
            raise BusinessRuleError("Cupom não encontrado. Confira o código.")
        return coupon

    async def _validate(self, coupon: Coupon, subtotal: Decimal, phone: str | None) -> Decimal:
        if not coupon.is_active:
            raise BusinessRuleError("Este cupom não está valendo no momento.")
        today = now_local().date()
        if coupon.valid_from and today < coupon.valid_from:
            raise BusinessRuleError(f"Este cupom vale a partir de {_br_date(coupon.valid_from)}.")
        if coupon.valid_until and today > coupon.valid_until:
            raise BusinessRuleError(f"Este cupom venceu em {_br_date(coupon.valid_until)}.")
        if subtotal < coupon.min_order_value:
            falta = coupon.min_order_value - subtotal
            raise BusinessRuleError(f"Faltam {_money(falta)} em itens para usar este cupom.")
        if coupon.max_uses is not None and await self._count_uses(coupon.id) >= coupon.max_uses:
            raise BusinessRuleError("Este cupom esgotou.")
        if (
            phone is not None
            and coupon.max_uses_per_customer is not None
            and await self._count_uses(coupon.id, phone) >= coupon.max_uses_per_customer
        ):
            raise BusinessRuleError("Você já usou este cupom o máximo de vezes.")
        return compute_discount(coupon, subtotal)

    async def preview(self, code: str, subtotal: Decimal) -> tuple[Coupon, Decimal]:
        """Cotação: sem trava e sem telefone (o limite por cliente só é checado no pedido)."""
        coupon = await self._find(code, lock=False)
        return coupon, await self._validate(coupon, subtotal, phone=None)

    async def apply(self, code: str, subtotal: Decimal, phone: str) -> tuple[Coupon, Decimal]:
        """Pedido: trava o cupom até o COMMIT, para o limite de usos não estourar em corrida."""
        coupon = await self._find(code, lock=True)
        return coupon, await self._validate(coupon, subtotal, phone=phone)

    # ── CRUD (painel, só o dono) ──────────────────────────────────────────────

    async def _out(self, coupon: Coupon, uses: int | None = None) -> CouponOut:
        out = CouponOut.model_validate(coupon)
        out.uses = uses if uses is not None else await self._count_uses(coupon.id)
        return out

    async def list_all(self) -> list[CouponOut]:
        uses = (
            select(Order.coupon_id, func.count().label("n"))
            .where(Order.coupon_id.is_not(None), Order.status != OrderStatus.CANCELLED)
            .group_by(Order.coupon_id)
            .subquery()
        )
        stmt = (
            select(Coupon, func.coalesce(uses.c.n, 0))
            .outerjoin(uses, uses.c.coupon_id == Coupon.id)
            .where(Coupon.deleted_at.is_(None))
            .order_by(Coupon.created_at.desc())
        )
        return [await self._out(c, n) for c, n in (await self.session.execute(stmt)).all()]

    async def _get(self, coupon_id: UUID) -> Coupon:
        coupon = await self.session.get(Coupon, coupon_id)
        if coupon is None or coupon.deleted_at is not None:
            raise NotFoundError("Cupom", coupon_id)
        return coupon

    async def _ensure_code_free(self, code: str, except_id: UUID | None = None) -> None:
        stmt = select(Coupon.id).where(Coupon.code == code, Coupon.deleted_at.is_(None))
        if except_id is not None:
            stmt = stmt.where(Coupon.id != except_id)
        if (await self.session.execute(stmt)).first() is not None:
            raise ConflictError(f"Já existe um cupom {code}.")

    async def create(self, data: CouponIn) -> CouponOut:
        await self._ensure_code_free(data.code)
        coupon = Coupon(**data.model_dump())
        self.session.add(coupon)
        await self.session.flush()
        await self.session.refresh(coupon)
        return await self._out(coupon, 0)

    async def update(self, coupon_id: UUID, data: CouponUpdate) -> CouponOut:
        coupon = await self._get(coupon_id)
        if coupon.version != data.version:
            raise OptimisticLockError("Cupom")
        await self._ensure_code_free(data.code, except_id=coupon_id)
        for k, v in data.model_dump(exclude={"version"}).items():
            setattr(coupon, k, v)
        try:
            await self.session.flush()
        except StaleDataError as exc:
            raise OptimisticLockError("Cupom") from exc
        await self.session.refresh(coupon)
        return await self._out(coupon)

    async def delete(self, coupon_id: UUID) -> None:
        """Soft delete: pedidos antigos continuam mostrando o código usado."""
        coupon = await self._get(coupon_id)
        coupon.soft_delete()
        await self.session.flush()
