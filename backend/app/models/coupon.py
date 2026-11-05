"""
app/models/coupon.py

Cupom de desconto digitado pelo cliente na sacola.

POR QUE NÃO HÁ CONTADOR DE USOS NA TABELA?
    Os usos são contados direto em `orders` (pedidos com o cupom que não
    foram cancelados). Um contador separado teria que ser decrementado em
    todo lugar que cancela pedido (painel, Pix vencido) e incrementado de
    novo quando um Pix pago atrasado reabre o pedido — fácil de esquecer
    um caminho e o número desandar. Contando nos pedidos, cancelar já
    devolve o uso sozinho.
"""

import enum
from datetime import date
from decimal import Decimal

from sqlalchemy import Boolean, Date, Enum, Index, Integer, Numeric, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, SoftDeleteMixin, TimestampMixin, UUIDMixin, VersionMixin


class CouponKind(str, enum.Enum):
    PERCENT = "percent"  # value = percentual sobre os itens (0,01 a 100)
    FIXED = "fixed"      # value = reais abatidos dos itens


class Coupon(Base, UUIDMixin, TimestampMixin, SoftDeleteMixin, VersionMixin):
    __tablename__ = "coupons"

    # Sempre gravado em maiúsculas e sem espaços (CouponIn normaliza), então
    # "bpm10 " e "BPM10" são o mesmo cupom.
    code: Mapped[str] = mapped_column(String(30), nullable=False)
    kind: Mapped[CouponKind] = mapped_column(
        Enum(CouponKind, name="coupon_kind_enum", values_callable=lambda x: [e.value for e in x]), nullable=False
    )
    value: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    # Comparado com o subtotal dos itens (sem a taxa de entrega)
    min_order_value: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0"))
    max_uses: Mapped[int | None] = mapped_column(Integer, nullable=True)  # None = sem limite
    # Por telefone do cliente — ex.: cupom de primeira compra = 1
    max_uses_per_customer: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Dias da loja (fuso de settings.TIMEZONE), ambos inclusivos. None = sem limite.
    valid_from: Mapped[date | None] = mapped_column(Date, nullable=True)
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    __table_args__ = (
        # Código único só entre cupons não apagados: dá para recriar um "BPM10"
        # depois de apagar o antigo, e o pedido velho continua apontando pro antigo.
        Index("uq_coupons_code_alive", "code", unique=True, postgresql_where=text("deleted_at IS NULL")),
    )
