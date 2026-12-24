"""Pix via API de Pagamentos do Mercado Pago.

Fluxo:
    1. create_pix  → POST /v1/payments (payment_method_id="pix")
                     devolve o "copia e cola" e o QR em base64
    2. O MP chama nosso webhook quando o status muda
       (POST /api/public/webhooks/mercadopago?data.id=123&type=payment)
    3. extract_webhook_payment_id valida a assinatura x-signature (se a chave
       secreta estiver configurada) e devolve o id
    4. O PaymentService chama fetch_status (GET /v1/payments/{id}) e só confia
       NESSA resposta para confirmar o pedido.

Documentação de referência: developers.mercadopago.com → Checkout Transparente → Pix
e "Notificações → Webhooks" (validação da assinatura).
"""

import hashlib
import hmac
import logging
from datetime import datetime
from decimal import Decimal

import httpx

from app.core.config import settings
from app.core.exceptions import PaymentGatewayError
from app.payments.base import ChargeState, ChargeStatus, CreatedCharge

logger = logging.getLogger(__name__)

API = "https://api.mercadopago.com"

_STATE_MAP: dict[str, ChargeState] = {
    "approved": "paid",
    "pending": "pending",
    "in_process": "pending",
    "authorized": "pending",
    "in_mediation": "pending",
    "rejected": "cancelled",
    "cancelled": "cancelled",
    "refunded": "refunded",
    "charged_back": "refunded",
}


class MercadoPagoGateway:
    name = "mercadopago"

    def __init__(self, access_token: str, webhook_secret: str | None) -> None:
        self._token = access_token
        self._secret = webhook_secret

    def _headers(self, idempotency_key: str | None = None) -> dict[str, str]:
        h = {"Authorization": f"Bearer {self._token}", "Content-Type": "application/json"}
        if idempotency_key:
            h["X-Idempotency-Key"] = idempotency_key
        return h

    async def create_pix(
        self,
        *,
        idempotency_key: str,
        external_reference: str,
        amount: Decimal,
        description: str,
        payer_email: str,
        payer_name: str,
        expires_at: datetime,
    ) -> CreatedCharge:
        first_name = (payer_name.split() or ["Cliente"])[0]
        body: dict = {
            "transaction_amount": float(amount),
            "description": description[:250],
            "payment_method_id": "pix",
            "external_reference": external_reference,
            "date_of_expiration": expires_at.isoformat(timespec="milliseconds"),
            "payer": {"email": payer_email, "first_name": first_name},
        }
        # O MP só aceita notification_url pública em HTTPS. Em dev (localhost)
        # o pedido ainda é confirmado pelo polling da tela de acompanhamento.
        if settings.PUBLIC_API_URL.startswith("https://"):
            body["notification_url"] = f"{settings.PUBLIC_API_URL}/api/public/webhooks/mercadopago"

        try:
            async with httpx.AsyncClient(timeout=15) as client:
                r = await client.post(f"{API}/v1/payments", json=body, headers=self._headers(idempotency_key))
        except httpx.HTTPError as exc:
            logger.exception("Mercado Pago indisponível: %s", exc)
            raise PaymentGatewayError() from exc

        if r.status_code >= 400:
            logger.error("Mercado Pago recusou o Pix (%s): %s", r.status_code, r.text[:500])
            raise PaymentGatewayError()

        data = r.json()
        tx = (data.get("point_of_interaction") or {}).get("transaction_data") or {}
        if not tx.get("qr_code"):
            logger.error("Resposta do MP sem qr_code: %s", str(data)[:500])
            raise PaymentGatewayError()

        return CreatedCharge(
            provider_payment_id=str(data["id"]),
            qr_code=tx["qr_code"],
            qr_code_base64=tx.get("qr_code_base64"),
            expires_at=expires_at,
            raw={"id": data["id"], "status": data.get("status")},
        )

    async def fetch_status(self, provider_payment_id: str) -> ChargeStatus:
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                r = await client.get(f"{API}/v1/payments/{provider_payment_id}", headers=self._headers())
        except httpx.HTTPError as exc:
            raise PaymentGatewayError("Não foi possível consultar o pagamento.") from exc
        if r.status_code >= 400:
            raise PaymentGatewayError("Não foi possível consultar o pagamento.")
        data = r.json()
        amount = data.get("transaction_amount")
        return ChargeStatus(
            provider_payment_id=str(data["id"]),
            state=_STATE_MAP.get(data.get("status", ""), "pending"),
            amount=Decimal(str(amount)) if amount is not None else None,
            external_reference=data.get("external_reference"),
            raw={"status": data.get("status"), "status_detail": data.get("status_detail")},
        )

    def extract_webhook_payment_id(self, *, headers: dict[str, str], query: dict[str, str], body: dict) -> str | None:
        if (body.get("type") or query.get("type")) not in (None, "payment"):
            return None
        data = body.get("data")
        data = data if isinstance(data, dict) else {}
        data_id = query.get("data.id") or str(data.get("id") or "")
        if not data_id:
            return None

        if self._secret:
            sig = headers.get("x-signature", "")
            request_id = headers.get("x-request-id", "")
            parts = dict(p.strip().split("=", 1) for p in sig.split(",") if "=" in p)
            ts, v1 = parts.get("ts"), parts.get("v1")
            if not ts or not v1:
                logger.warning("Webhook MP sem assinatura — ignorado")
                return None
            manifest = f"id:{data_id.lower()};request-id:{request_id};ts:{ts};"
            expected = hmac.new(self._secret.encode(), manifest.encode(), hashlib.sha256).hexdigest()
            if not hmac.compare_digest(expected, v1):
                logger.warning("Webhook MP com assinatura inválida — ignorado")
                return None

        return data_id
