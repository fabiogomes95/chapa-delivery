"""
app/models/menu.py

Cardápio. Diferença em relação ao BarrioERP: os "complementos" viraram grupos
de opções com preço e regra de mínimo/máximo, porque no delivery o cliente
escolhe sozinho (não tem garçom pra perguntar "qual molho?").

Formato de option_groups (JSONB):
    [
      {"id": "g1", "name": "Ponto da carne", "min": 1, "max": 1,
       "options": [{"id": "o1", "name": "Mal passada", "price": "0.00"}, ...]},
      {"id": "g2", "name": "Adicionais", "min": 0, "max": 3,
       "options": [{"id": "o3", "name": "Bacon", "price": "4.00"}]}
    ]

Por que JSONB e não tabelas option_group/option?
    Os grupos só fazem sentido dentro do item, nunca são consultados
    isoladamente, e no pedido viram snapshot de qualquer jeito. JSONB deixa o
    CRUD do painel trivial (salva o item inteiro). O backend valida a estrutura
    (schemas/menu.py) e o preço de cada opção é sempre lido daqui — nunca do
    que o navegador do cliente mandou.
"""

from decimal import Decimal
from uuid import UUID

from sqlalchemy import ForeignKey, Index, Integer, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, SoftDeleteMixin, TimestampMixin, UUIDMixin


class MenuCategory(Base, UUIDMixin, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "menu_categories"

    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)

    items: Mapped[list["MenuItem"]] = relationship(back_populates="category")


class MenuItem(Base, UUIDMixin, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "menu_items"

    category_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("menu_categories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # is_active = está no cardápio | is_available = tem hoje (esgotou → False)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
    is_available: Mapped[bool] = mapped_column(default=True, nullable=False)
    option_groups: Mapped[list[dict]] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")

    category: Mapped[MenuCategory] = relationship(back_populates="items")

    __table_args__ = (Index("ix_menu_items_category_active", "category_id", "is_active"),)
