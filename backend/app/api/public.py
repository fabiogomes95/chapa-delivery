"""Rotas PÚBLICAS — o que o cliente final usa, sem login.

Superfície mínima de propósito: ler loja/cardápio/bairros, cotar carrinho,
criar pedido, acompanhar pedido pelo token, e o webhook do gateway.
Tudo com rate limit (ficam abertas pra internet).
"""

import logging

from fastapi import APIRouter, HTTPException, Request

from app.api.deps import DBSession
from app.core.rate_limit import limiter
from app.payments import get_gateway
from app.schemas.menu import PublicCategory
from app.schemas.order import CartQuoteIn, CartQuoteOut, CheckoutIn, CreatedOrderOut, PublicOrderOut
from app.schemas.store import PublicStore, PublicZone
from app.services.menu_service import MenuService
from app.services.order_service import OrderService
from app.services.payment_service import PaymentService
from app.services.store_service import StoreService, accepted_payment_methods, is_open_now

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/public", tags=["público"])


@router.get("/store", response_model=PublicStore)
@limiter.limit("60/minute")
async def get_store(request: Request, session: DBSession) -> PublicStore:
    s = await StoreService(session).get()
    return PublicStore(
        name=s.name,
        tagline=s.tagline,
        phone=s.phone,
        whatsapp=s.whatsapp,
        address=s.address,
        logo_url=s.logo_url,
        is_open_now=is_open_now(s),
        closed_message=s.closed_message,
        opening_hours=s.opening_hours or {},
        min_order_value=s.min_order_value,
        prep_time_minutes=s.prep_time_minutes,
        accepts_delivery=s.accepts_delivery,
        accepts_pickup=s.accepts_pickup,
        payment_methods=[m.value for m in accepted_payment_methods(s)],
    )


@router.get("/menu", response_model=list[PublicCategory])
@limiter.limit("60/minute")
async def get_menu(request: Request, session: DBSession) -> list[PublicCategory]:
    return await MenuService(session).public_menu()


@router.get("/zones", response_model=list[PublicZone])
@limiter.limit("60/minute")
async def get_zones(request: Request, session: DBSession) -> list:
    return await StoreService(session).list_zones(only_active=True)


@router.post("/cart/quote", response_model=CartQuoteOut)
@limiter.limit("60/minute")
async def quote_cart(request: Request, body: CartQuoteIn, session: DBSession) -> CartQuoteOut:
    quote, _, _ = await OrderService(session).quote(body.items, body.fulfillment, body.zone_id, body.coupon_code)
    return quote


@router.post("/orders", response_model=CreatedOrderOut, status_code=201)
@limiter.limit("6/minute")
async def create_order(request: Request, body: CheckoutIn, session: DBSession) -> CreatedOrderOut:
    order = await OrderService(session).create(body)
    return CreatedOrderOut(code=order.code, tracking_token=order.tracking_token, status=order.status)


@router.get("/orders/{token}", response_model=PublicOrderOut)
@limiter.limit("30/minute")
async def track_order(request: Request, token: str, session: DBSession) -> PublicOrderOut:
    svc = OrderService(session)
    order = await svc.get_by_token(token)
    await svc.payments.maybe_sync_for_tracking(order)
    order = await svc.get_by_token(token)
    return await svc.to_public(order)


@router.post("/webhooks/mercadopago", status_code=200)
@limiter.limit("300/minute")
async def mercadopago_webhook(request: Request, session: DBSession) -> dict:
    """
    Aviso que não é nosso ou já foi tratado responde 200. Se a consulta ao MP falhar,
    responde 503 para ele reenviar mais tarde: engolir o erro perderia o pagamento de
    quem já fechou a tela de acompanhamento.
    """
    try:
        body = await request.json()
    except Exception:
        body = {}
    gateway = get_gateway()
    payment_id = gateway.extract_webhook_payment_id(
        headers={k.lower(): v for k, v in request.headers.items()},
        query=dict(request.query_params),
        body=body if isinstance(body, dict) else {},
    )
    if payment_id:
        try:
            await PaymentService(session, gateway).sync_charge(payment_id)
        except Exception:
            logger.exception("Erro ao processar webhook do pagamento %s", payment_id)
            raise HTTPException(status_code=503, detail="Tente de novo mais tarde.") from None
    return {"ok": True}
