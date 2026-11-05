"""
app/payments/base.py

Contrato que qualquer gateway de Pix precisa cumprir.

POR QUE UMA INTERFACE (e não chamar o Mercado Pago direto no service)?
    1. Desenvolvimento/testes sem conta real: FakeGateway gera Pix de mentira.
    2. Trocar de gateway (Asaas, Efí, PagSeguro…) = escrever uma classe nova,
       sem tocar no OrderService.
    (Mesma decisão em aberto do PENDENTE_NEGOCIO.md do BarrioERP.)

REGRA DE OURO DO WEBHOOK:
    O corpo do webhook NUNCA é a fonte da verdade. Ele só diz "olha o
    pagamento X". O backend então PERGUNTA ao gateway (fetch_status) qual é o
    status real. Assim, alguém que descubra a URL do webhook e mande um POST
    falso "pago!" não consegue confirmar pedido nenhum.
"""

from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import Literal, Protocol

ChargeState = Literal["pending", "paid", "cancelled", "expired", "refunded"]


@dataclass
class CreatedCharge:
    provider_payment_id: str
    qr_code: str
    qr_code_base64: str | None
    expires_at: datetime
    raw: dict = field(default_factory=dict)


@dataclass
class ChargeStatus:
    provider_payment_id: str
    state: ChargeState
    amount: Decimal | None
    external_reference: str | None
    raw: dict = field(default_factory=dict)


class PaymentGateway(Protocol):
    name: str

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
    ) -> CreatedCharge: ...

    async def fetch_status(self, provider_payment_id: str) -> ChargeStatus: ...

    def extract_webhook_payment_id(
        self, *, headers: dict[str, str], query: dict[str, str], body: dict
    ) -> str | None:
        """Valida a origem (quando possível) e devolve o id do pagamento citado, ou None."""
        ...
