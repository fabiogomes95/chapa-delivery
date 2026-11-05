"""
app/payments/fake.py

Gateway de mentira para desenvolvimento. O painel mostra um botão
"Simular pagamento" quando PAYMENT_PROVIDER=fake (ver api/admin/orders.py).

O estado "pago" fica num set em memória do processo — suficiente pra dev
com um uvicorn só. Nunca use em produção (config impede: ver main.py).
"""

import uuid
from datetime import datetime
from decimal import Decimal

from app.payments.base import ChargeStatus, CreatedCharge
from app.payments.brcode import build_static_pix

_paid: set[str] = set()
_amounts: dict[str, Decimal] = {}
_refs: dict[str, str] = {}


class FakeGateway:
    name = "fake"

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
        pid = f"fake_{uuid.uuid4().hex[:20]}"
        _amounts[pid] = amount
        _refs[pid] = external_reference
        code = build_static_pix(
            key="teste@exemplo.com", amount=amount, merchant_name="LOJA TESTE", city="NATAL", txid=pid[-20:]
        )
        return CreatedCharge(provider_payment_id=pid, qr_code=code, qr_code_base64=None, expires_at=expires_at)

    async def fetch_status(self, provider_payment_id: str) -> ChargeStatus:
        return ChargeStatus(
            provider_payment_id=provider_payment_id,
            state="paid" if provider_payment_id in _paid else "pending",
            amount=_amounts.get(provider_payment_id),
            external_reference=_refs.get(provider_payment_id),
        )

    def extract_webhook_payment_id(self, *, headers: dict[str, str], query: dict[str, str], body: dict) -> str | None:
        return (body.get("data") or {}).get("id")

    # ── só do fake ──
    @staticmethod
    def mark_paid(provider_payment_id: str) -> None:
        _paid.add(provider_payment_id)
