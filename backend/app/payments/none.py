"""
app/payments/none.py

"Sem gateway": a loja ainda não tem conta num gateway de Pix (ou não quer Pix
na hora). O sistema sobe normalmente e vende com Pix na entrega, cartão e
dinheiro; o Pix na hora some do checkout e não pode ser ligado no painel.

POR QUE UMA CLASSE (e não `gateway = None` espalhado pelo código)?
    PaymentService e o webhook continuam chamando a mesma interface; quem
    tenta gerar Pix aqui recebe um erro claro em vez de um AttributeError.
"""

from datetime import datetime
from decimal import Decimal

from app.core.exceptions import PaymentGatewayError
from app.payments.base import ChargeStatus, CreatedCharge

_MSG = "Pix na hora não está disponível. Escolha outra forma de pagamento."


class NoGateway:
    name = "none"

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
        raise PaymentGatewayError(_MSG)

    async def fetch_status(self, provider_payment_id: str) -> ChargeStatus:
        raise PaymentGatewayError(_MSG)

    def extract_webhook_payment_id(self, *, headers: dict[str, str], query: dict[str, str], body: dict) -> str | None:
        return None  # sem gateway, nenhum webhook é nosso
