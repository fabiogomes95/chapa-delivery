"""
app/services/order_state.py

Máquina de estados do pedido — separada do OrderService para que o
PaymentService (confirmação de Pix) use exatamente as mesmas regras sem
import circular.
"""

from datetime import UTC, datetime
from uuid import UUID

from app.core.exceptions import BusinessRuleError
from app.models.order import (
    FulfillmentType,
    Order,
    OrderStatus,
    OrderStatusHistory,
    PaymentMethod,
    PaymentStatus,
)

S = OrderStatus

# Para onde cada status pode ir. Permite "pular" etapas que muitas cozinhas
# não usam (aceitar e já marcar pronto), mas nunca voltar para trás.
_FORWARD: dict[OrderStatus, set[OrderStatus]] = {
    S.AWAITING_PAYMENT: {S.RECEIVED},
    S.RECEIVED: {S.ACCEPTED, S.PREPARING},
    S.ACCEPTED: {S.PREPARING, S.READY},
    S.PREPARING: {S.READY},
    S.READY: {S.OUT_FOR_DELIVERY, S.COMPLETED},
    S.OUT_FOR_DELIVERY: {S.COMPLETED},
    S.COMPLETED: set(),
    S.CANCELLED: set(),
}

FINAL = {S.COMPLETED, S.CANCELLED}
ACTIVE = set(OrderStatus) - FINAL

_TIMESTAMP = {
    S.RECEIVED: "received_at",
    S.ACCEPTED: "accepted_at",
    S.READY: "ready_at",
    S.OUT_FOR_DELIVERY: "dispatched_at",
    S.COMPLETED: "completed_at",
    S.CANCELLED: "cancelled_at",
}


def allowed_next(order: Order) -> set[OrderStatus]:
    nxt = set(_FORWARD[order.status])
    if order.fulfillment == FulfillmentType.DELIVERY:
        # entrega precisa passar por "saiu para entrega" antes de concluir
        if order.status == S.READY:
            nxt.discard(S.COMPLETED)
    else:
        nxt.discard(S.OUT_FOR_DELIVERY)
    if order.status not in FINAL:
        nxt.add(S.CANCELLED)
    return nxt


def apply_transition(
    order: Order,
    to: OrderStatus,
    *,
    user_id: UUID | None = None,
    note: str | None = None,
    force: bool = False,
) -> None:
    """
    Muda o status, carimba o horário e registra no histórico.
    force=True é só para o sistema (ex.: Pix pago depois de expirar).
    """
    if not force and to not in allowed_next(order):
        raise BusinessRuleError(f"Não é possível mudar o pedido de '{order.status.value}' para '{to.value}'.")

    now = datetime.now(UTC)
    previous = order.status
    order.status = to
    field = _TIMESTAMP.get(to)
    if field:
        setattr(order, field, now)

    # Pagamento na entrega: concluir o pedido = o dinheiro/maquininha voltou com o entregador
    if (
        to == S.COMPLETED
        and order.payment_method != PaymentMethod.PIX_ONLINE
        and order.payment_status == PaymentStatus.PENDING
    ):
        order.payment_status = PaymentStatus.PAID

    order.history.append(
        OrderStatusHistory(from_status=previous.value if previous else None, to_status=to.value, user_id=user_id, note=note)
    )
