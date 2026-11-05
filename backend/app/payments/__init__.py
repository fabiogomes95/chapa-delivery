from functools import lru_cache

from app.core.config import settings
from app.payments.base import PaymentGateway
from app.payments.fake import FakeGateway
from app.payments.mercadopago import MercadoPagoGateway


@lru_cache
def get_gateway() -> PaymentGateway:
    if settings.PAYMENT_PROVIDER == "mercadopago":
        if not settings.MERCADOPAGO_ACCESS_TOKEN:
            raise RuntimeError("PAYMENT_PROVIDER=mercadopago exige MERCADOPAGO_ACCESS_TOKEN no .env")
        return MercadoPagoGateway(settings.MERCADOPAGO_ACCESS_TOKEN, settings.MERCADOPAGO_WEBHOOK_SECRET)
    return FakeGateway()
