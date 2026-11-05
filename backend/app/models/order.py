"""
app/models/order.py

Pedido de delivery/retirada.

MÁQUINA DE ESTADOS (ver services/order_state.py):

    awaiting_payment ──(Pix confirmado)──► received
          │                                    │
          └──(Pix expirou)──► cancelled        ▼
                                           accepted ──► preparing ──► ready
                                                                        │
                                   delivery: out_for_delivery ◄─────────┤
                                                   │                    │
                                                   ▼                    ▼ (retirada)
                                               completed ◄──────────────┘

    Qualquer estado antes de completed pode ir para cancelled.

Pagamento é um eixo SEPARADO do status (payment_status), porque:
    - Pix online: pago antes de entrar na cozinha
    - Dinheiro/cartão na entrega: o pedido anda até completed com
      payment_status=pending, e vira paid quando o entregador volta / ao concluir.
"""

import enum
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import DateTime, Enum, ForeignKey, Index, Integer, Numeric, Sequence, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, UUIDMixin, VersionMixin


def _enum(cls: type[enum.Enum], name: str) -> Enum:
    return Enum(cls, name=name, values_callable=lambda x: [e.value for e in x])


class FulfillmentType(str, enum.Enum):
    DELIVERY = "delivery"
    PICKUP = "pickup"


class OrderStatus(str, enum.Enum):
    AWAITING_PAYMENT = "awaiting_payment"
    RECEIVED = "received"
    ACCEPTED = "accepted"
    PREPARING = "preparing"
    READY = "ready"
    OUT_FOR_DELIVERY = "out_for_delivery"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class PaymentMethod(str, enum.Enum):
    CASH = "cash"
    CARD_ON_DELIVERY = "card_on_delivery"
    PIX_ON_DELIVERY = "pix_on_delivery"
    PIX_ONLINE = "pix_online"


class PaymentStatus(str, enum.Enum):
    PENDING = "pending"
    PAID = "paid"
    REFUNDED = "refunded"
    FAILED = "failed"


# Número curto e legível do pedido (#1001, #1002…) — o que o cliente fala
# no telefone e o que aparece na comanda impressa. Sequence do Postgres
# garante unicidade mesmo com pedidos simultâneos.
order_code_seq = Sequence("order_code_seq", start=1001)


class Order(Base, UUIDMixin, TimestampMixin, VersionMixin):
    __tablename__ = "orders"

    code: Mapped[int] = mapped_column(
        Integer, order_code_seq, server_default=order_code_seq.next_value(), unique=True, nullable=False
    )
    tracking_token: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)

    status: Mapped[OrderStatus] = mapped_column(_enum(OrderStatus, "order_status_enum"), nullable=False, index=True)
    fulfillment: Mapped[FulfillmentType] = mapped_column(_enum(FulfillmentType, "fulfillment_enum"), nullable=False)

    # Cliente (snapshot — se o cliente trocar o nome depois, o pedido antigo não muda)
    customer_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("customers.id", ondelete="SET NULL"), nullable=True, index=True
    )
    customer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    customer_phone: Mapped[str] = mapped_column(String(20), nullable=False)

    # Endereço (só delivery) — snapshot do bairro e da taxa
    zone_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("delivery_zones.id", ondelete="SET NULL"), nullable=True
    )
    zone_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    address_street: Mapped[str | None] = mapped_column(String(200), nullable=True)
    address_number: Mapped[str | None] = mapped_column(String(20), nullable=True)
    address_complement: Mapped[str | None] = mapped_column(String(120), nullable=True)
    address_reference: Mapped[str | None] = mapped_column(String(200), nullable=True)

    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    subtotal: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    delivery_fee: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0"))
    # Desconto do cupom — incide só sobre os itens, nunca sobre a taxa de entrega
    discount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0"))
    total: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    # Cupom usado: o id conta os usos; o código é snapshot (o dono pode apagar o cupom depois)
    coupon_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("coupons.id", ondelete="SET NULL"), nullable=True, index=True
    )
    coupon_code: Mapped[str | None] = mapped_column(String(30), nullable=True)

    payment_method: Mapped[PaymentMethod] = mapped_column(_enum(PaymentMethod, "payment_method_enum"), nullable=False)
    payment_status: Mapped[PaymentStatus] = mapped_column(
        _enum(PaymentStatus, "payment_status_enum"), nullable=False, default=PaymentStatus.PENDING
    )
    # Dinheiro: "troco para quanto?" (None = não precisa de troco)
    change_for: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)

    estimated_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    cancel_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)

    # Marcos de tempo (para o cliente ver a linha do tempo e para relatório de SLA)
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ready_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    dispatched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    items: Mapped[list["OrderItem"]] = relationship(
        back_populates="order", cascade="all, delete-orphan", order_by="OrderItem.position"
    )
    history: Mapped[list["OrderStatusHistory"]] = relationship(
        back_populates="order", cascade="all, delete-orphan", order_by="OrderStatusHistory.created_at"
    )
    pix_charges: Mapped[list["PixCharge"]] = relationship(  # noqa: F821
        back_populates="order", cascade="all, delete-orphan"
    )

    __table_args__ = (
        Index("ix_orders_status_created", "status", "created_at"),
        Index("ix_orders_created_at", "created_at"),
    )


class OrderItem(Base, UUIDMixin, TimestampMixin):
    """Snapshot do item: nome, preço e opções no momento da compra."""

    __tablename__ = "order_items"

    order_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    menu_item_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("menu_items.id", ondelete="SET NULL"), nullable=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)  # preço base + opções
    # [{"group": "Adicionais", "name": "Bacon", "price": "4.00"}, ...]
    options: Mapped[list[dict]] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    notes: Mapped[str | None] = mapped_column(String(300), nullable=True)
    line_total: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)

    order: Mapped[Order] = relationship(back_populates="items")


class OrderStatusHistory(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "order_status_history"

    order_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    from_status: Mapped[str | None] = mapped_column(String(30), nullable=True)
    to_status: Mapped[str] = mapped_column(String(30), nullable=False)
    # None = sistema (ex.: webhook do Pix, expiração automática)
    user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)

    order: Mapped[Order] = relationship(back_populates="history")
