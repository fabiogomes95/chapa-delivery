"""Operação de pedidos no painel + SSE em tempo real + relatórios."""

import asyncio
from uuid import UUID

from fastapi import APIRouter, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.api.deps import CurrentUser, CurrentUserSSE, DBSession, OwnerUser
from app.core import events
from app.core.config import settings
from app.core.exceptions import BusinessRuleError, NotFoundError
from app.models.payment import PixChargeStatus
from app.payments.fake import FakeGateway
from app.schemas.order import CancelIn, MarkPaidIn, OrderOut, StatusUpdateIn
from app.services.order_service import OrderService, day_range
from app.services.payment_service import PaymentService
from app.services.report_service import ReportService, SummaryOut

router = APIRouter(tags=["painel: pedidos"])


class OrderPage(BaseModel):
    items: list[OrderOut]
    total: int


class PanelInfo(BaseModel):
    payment_provider: str
    timezone: str


@router.get("/info", response_model=PanelInfo)
async def panel_info(_: CurrentUser) -> PanelInfo:
    return PanelInfo(payment_provider=settings.PAYMENT_PROVIDER, timezone=settings.TIMEZONE)


@router.get("/orders/board", response_model=list[OrderOut])
async def board(_: CurrentUser, session: DBSession) -> list[OrderOut]:
    svc = OrderService(session)
    return [await svc.to_admin(o) for o in await svc.list_board()]


@router.get("/orders", response_model=OrderPage)
async def history(
    _: CurrentUser,
    session: DBSession,
    date_from: str | None = None,
    date_to: str | None = None,
    q: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> OrderPage:
    d0, d1 = day_range(date_from, date_to)
    svc = OrderService(session)
    rows, total = await svc.list_history(date_from=d0, date_to=d1, search=q, limit=limit, offset=offset)
    return OrderPage(items=[await svc.to_admin(o) for o in rows], total=total)


@router.get("/orders/{order_id}", response_model=OrderOut)
async def get_order(order_id: UUID, _: CurrentUser, session: DBSession) -> OrderOut:
    svc = OrderService(session)
    return await svc.to_admin(await svc.get(order_id))


@router.post("/orders/{order_id}/status", response_model=OrderOut)
async def change_status(order_id: UUID, body: StatusUpdateIn, user: CurrentUser, session: DBSession) -> OrderOut:
    svc = OrderService(session)
    return await svc.to_admin(await svc.change_status(order_id, body.status, body.version, user.id, body.note))


@router.post("/orders/{order_id}/cancel", response_model=OrderOut)
async def cancel(order_id: UUID, body: CancelIn, user: CurrentUser, session: DBSession) -> OrderOut:
    svc = OrderService(session)
    return await svc.to_admin(await svc.cancel(order_id, body.version, body.reason, user.id))


@router.post("/orders/{order_id}/mark-paid", response_model=OrderOut)
async def mark_paid(order_id: UUID, body: MarkPaidIn, _: CurrentUser, session: DBSession) -> OrderOut:
    svc = OrderService(session)
    return await svc.to_admin(await svc.mark_paid(order_id, body.version))


@router.post("/orders/{order_id}/simulate-pix", response_model=OrderOut)
async def simulate_pix(order_id: UUID, _: CurrentUser, session: DBSession) -> OrderOut:
    """Só existe com PAYMENT_PROVIDER=fake — finge que o cliente pagou o Pix."""
    if settings.PAYMENT_PROVIDER != "fake":
        raise NotFoundError("Rota")
    svc = OrderService(session)
    order = await svc.get(order_id)
    pending = [c for c in order.pix_charges if c.status == PixChargeStatus.PENDING]
    if not pending:
        raise BusinessRuleError("Este pedido não tem Pix pendente.")
    for c in pending:
        FakeGateway.mark_paid(c.provider_payment_id)
        await PaymentService(session).sync_charge(c.provider_payment_id)
    return await svc.to_admin(await svc.get(order_id))


@router.get("/events")
async def stream(request: Request, _: CurrentUserSSE) -> StreamingResponse:
    """
    Server-Sent Events: o painel recebe "pedido novo"/"pedido mudou" na hora,
    toca o alerta e recarrega o quadro. Heartbeat a cada 20s mantém a conexão
    viva atrás de proxy/Cloudflare.
    """

    async def gen():
        queue = events.subscribe()
        try:
            yield "retry: 3000\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    payload = await asyncio.wait_for(queue.get(), timeout=20)
                    yield f"data: {payload}\n\n"
                except TimeoutError:
                    yield ": ping\n\n"
        finally:
            events.unsubscribe(queue)

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/reports/summary", response_model=SummaryOut)
async def summary(
    _: OwnerUser, session: DBSession, date_from: str | None = None, date_to: str | None = None
) -> SummaryOut:
    d0, d1 = day_range(date_from, date_to)
    return await ReportService(session, settings.TIMEZONE).summary(d0, d1)
