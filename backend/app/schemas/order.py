"""Pedidos: o que o cliente envia e o que a loja e o painel recebem."""
import re
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models.order import FulfillmentType, OrderStatus, PaymentMethod, PaymentStatus


def _only_digits(v: str) -> str:
    return re.sub(r"\D", "", v or "")


# ── Entrada do checkout (cliente) ─────────────────────────────────────────────

class CartItemIn(BaseModel):
    """
    O cliente manda SÓ ids e quantidades — nunca preço. O backend recalcula
    tudo a partir do cardápio do banco (ver OrderService._price_items).
    """

    menu_item_id: UUID
    quantity: int = Field(ge=1, le=50)
    option_ids: list[str] = Field(default_factory=list, max_length=30)
    notes: str | None = Field(default=None, max_length=300)


class AddressIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    zone_id: UUID
    street: str = Field(min_length=2, max_length=200)
    number: str = Field(min_length=1, max_length=20)
    complement: str | None = Field(default=None, max_length=120)
    reference: str | None = Field(default=None, max_length=200)


class CartQuoteIn(BaseModel):
    fulfillment: FulfillmentType
    zone_id: UUID | None = None
    items: list[CartItemIn] = Field(min_length=1, max_length=60)
    # Cupom digitado pelo cliente; o desconto é sempre calculado no servidor
    coupon_code: str | None = Field(default=None, max_length=40)


class CheckoutIn(BaseModel):
    # Nome só com espaços passaria no tamanho mínimo e derrubaria o acompanhamento
    model_config = ConfigDict(str_strip_whitespace=True)

    fulfillment: FulfillmentType
    customer_name: str = Field(min_length=2, max_length=120)
    customer_phone: str
    customer_email: EmailStr | None = None
    address: AddressIn | None = None
    payment_method: PaymentMethod
    change_for: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    notes: str | None = Field(default=None, max_length=500)
    items: list[CartItemIn] = Field(min_length=1, max_length=60)
    # Cupom digitado pelo cliente; o desconto é sempre calculado no servidor
    coupon_code: str | None = Field(default=None, max_length=40)

    @field_validator("customer_phone")
    @classmethod
    def _phone(cls, v: str) -> str:
        digits = _only_digits(v)
        if digits.startswith("55") and len(digits) in (12, 13):
            digits = digits[2:]
        if len(digits) not in (10, 11):
            raise ValueError("Telefone inválido — use DDD + número")
        return digits

    @model_validator(mode="after")
    def _consistency(self) -> "CheckoutIn":
        if self.fulfillment == FulfillmentType.DELIVERY and self.address is None:
            raise ValueError("Endereço é obrigatório para entrega")
        if self.payment_method != PaymentMethod.CASH:
            self.change_for = None
        if self.payment_method == PaymentMethod.PIX_ONLINE and not self.customer_email:
            raise ValueError("Informe um e-mail para pagar com Pix online")
        return self


class CartLine(BaseModel):
    menu_item_id: UUID
    name: str
    quantity: int
    unit_price: Decimal
    options: list[dict]
    notes: str | None
    line_total: Decimal


class CartQuoteOut(BaseModel):
    lines: list[CartLine]
    subtotal: Decimal
    delivery_fee: Decimal
    discount: Decimal = Decimal("0")
    total: Decimal
    # Cupom aceito (já normalizado) ou o motivo da recusa — a cotação não falha por cupom
    coupon_code: str | None = None
    coupon_error: str | None = None
    estimated_minutes: int
    min_order_value: Decimal
    below_minimum: bool


# ── Saída ─────────────────────────────────────────────────────────────────────

class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    name: str
    quantity: int
    unit_price: Decimal
    options: list[dict]
    notes: str | None
    line_total: Decimal


class PixOut(BaseModel):
    qr_code: str
    qr_code_base64: str | None
    expires_at: datetime
    amount: Decimal
    status: str


class TimelineEntry(BaseModel):
    status: str
    at: datetime


class PublicOrderOut(BaseModel):
    """Acompanhamento pelo cliente — sem dados de outros clientes, sem ids internos."""

    code: int
    tracking_token: str
    status: OrderStatus
    fulfillment: FulfillmentType
    customer_name: str
    zone_name: str | None
    address_line: str | None
    items: list[OrderItemOut]
    subtotal: Decimal
    delivery_fee: Decimal
    discount: Decimal
    coupon_code: str | None
    total: Decimal
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    change_for: Decimal | None
    estimated_minutes: int
    created_at: datetime
    cancel_reason: str | None
    timeline: list[TimelineEntry]
    pix: PixOut | None
    store_whatsapp: str | None


class OrderOut(BaseModel):
    """Visão completa para o painel."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: int
    tracking_token: str
    version: int
    status: OrderStatus
    fulfillment: FulfillmentType
    customer_id: UUID | None
    customer_name: str
    customer_phone: str
    customer_orders_count: int | None = None
    zone_name: str | None
    address_street: str | None
    address_number: str | None
    address_complement: str | None
    address_reference: str | None
    notes: str | None
    items: list[OrderItemOut]
    subtotal: Decimal
    delivery_fee: Decimal
    discount: Decimal
    coupon_code: str | None
    total: Decimal
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    change_for: Decimal | None
    estimated_minutes: int
    cancel_reason: str | None
    created_at: datetime
    received_at: datetime | None
    accepted_at: datetime | None
    ready_at: datetime | None
    dispatched_at: datetime | None
    completed_at: datetime | None
    cancelled_at: datetime | None


class StatusUpdateIn(BaseModel):
    status: OrderStatus
    version: int
    note: str | None = Field(default=None, max_length=300)


class CancelIn(BaseModel):
    version: int
    reason: str = Field(min_length=3, max_length=300)


class MarkPaidIn(BaseModel):
    version: int


class CreatedOrderOut(BaseModel):
    code: int
    tracking_token: str
    status: OrderStatus
