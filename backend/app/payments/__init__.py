"""Escolhe o gateway de pagamento conforme o PAYMENT_PROVIDER do .env."""
from functools import lru_cache

from app.core.config import settings
from app.payments.base import PaymentGateway
from app.payments.fake import FakeGateway
from app.payments.mercadopago import MercadoPagoGateway
from app.payments.none import NoGateway


def pix_online_available() -> bool:
    """Pix na hora só existe com um gateway de verdade (ou o fake, em desenvolvimento)."""
    return settings.PAYMENT_PROVIDER != "none"


@lru_cache
def get_gateway() -> PaymentGateway:
    if settings.PAYMENT_PROVIDER == "none":
        return NoGateway()
    if settings.PAYMENT_PROVIDER == "mercadopago":
        if not settings.MERCADOPAGO_ACCESS_TOKEN:
            raise RuntimeError("PAYMENT_PROVIDER=mercadopago exige MERCADOPAGO_ACCESS_TOKEN no .env")
        return MercadoPagoGateway(settings.MERCADOPAGO_ACCESS_TOKEN, settings.MERCADOPAGO_WEBHOOK_SECRET)
    return FakeGateway()
