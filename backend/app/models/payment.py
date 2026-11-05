"""
app/models/payment.py

Cobrança Pix online gerada no gateway.

Um pedido pode ter mais de uma cobrança ao longo da vida (ex.: a primeira
expirou e o cliente pediu um QR novo), por isso é 1:N e não colunas no pedido.
provider_payment_id é UNIQUE: é a chave de idempotência do webhook — o mesmo
aviso chegando duas vezes não confirma o pedido duas vezes.
"""

import enum
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import DateTime, Enum, ForeignKey, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, UUIDMixin


class PixChargeStatus(str, enum.Enum):
    PENDING = "pending"
    PAID = "paid"
    EXPIRED = "expired"
    CANCELLED = "cancelled"
    REFUNDED = "refunded"


class PixCharge(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "pix_charges"

    order_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    provider: Mapped[str] = mapped_column(String(30), nullable=False)
    provider_payment_id: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    status: Mapped[PixChargeStatus] = mapped_column(
        Enum(PixChargeStatus, name="pix_charge_status_enum", values_callable=lambda x: [e.value for e in x]),
        nullable=False,
        default=PixChargeStatus.PENDING,
    )
    qr_code: Mapped[str] = mapped_column(Text, nullable=False)          # "copia e cola"
    qr_code_base64: Mapped[str | None] = mapped_column(Text, nullable=True)  # PNG pronto, se o gateway mandar
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    raw_last_status: Mapped[dict | None] = mapped_column(JSONB, nullable=True)

    order: Mapped["Order"] = relationship(back_populates="pix_charges")  # noqa: F821
