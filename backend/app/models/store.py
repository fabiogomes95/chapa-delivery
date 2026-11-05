"""
app/models/store.py

Configuração da loja (linha única) e zonas de entrega por bairro.

POR QUE UMA TABELA DE UMA LINHA SÓ (e não .env)?
    Coisas que o dono muda no dia a dia — abrir/fechar a loja, pedido mínimo,
    tempo de preparo, horário — precisam ser editáveis pelo painel, sem
    reiniciar o servidor. O .env fica só com segredos e infraestrutura.
    O id fixo = 1 + CHECK garante que nunca existam duas configurações.
"""

from decimal import Decimal

from sqlalchemy import CheckConstraint, Integer, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, SoftDeleteMixin, TimestampMixin, UUIDMixin


class StoreSettings(Base, TimestampMixin):
    __tablename__ = "store_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    name: Mapped[str] = mapped_column(String(120), nullable=False, default="Minha Loja")
    tagline: Mapped[str | None] = mapped_column(String(200), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    # Só dígitos, formato 55DDDNUMERO — usado no botão "falar no WhatsApp"
    whatsapp: Mapped[str | None] = mapped_column(String(20), nullable=True)
    address: Mapped[str | None] = mapped_column(String(300), nullable=True)
    logo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    # Interruptor manual: o dono pode fechar a loja mesmo dentro do horário
    # (acabou o gás, cozinha lotada…). Pedido só entra se is_open E dentro do horário.
    is_open: Mapped[bool] = mapped_column(default=True, nullable=False)
    # {"0": [["18:00","23:30"]], ...} — chave = weekday() do Python (0 = segunda).
    # Vários intervalos por dia são permitidos. Intervalo que cruza a meia-noite
    # ("18:00"→"02:00") também funciona. Vazio/ausente = fechado no dia.
    opening_hours: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")
    closed_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    min_order_value: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0"))
    prep_time_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    accepts_delivery: Mapped[bool] = mapped_column(default=True, nullable=False)
    accepts_pickup: Mapped[bool] = mapped_column(default=True, nullable=False)

    # Formas de pagamento aceitas
    accepts_cash: Mapped[bool] = mapped_column(default=True, nullable=False)
    accepts_card_on_delivery: Mapped[bool] = mapped_column(default=True, nullable=False)
    accepts_pix_on_delivery: Mapped[bool] = mapped_column(default=True, nullable=False)
    accepts_pix_online: Mapped[bool] = mapped_column(default=False, nullable=False)

    __table_args__ = (CheckConstraint("id = 1", name="ck_store_settings_singleton"),)


class DeliveryZone(Base, UUIDMixin, TimestampMixin, SoftDeleteMixin):
    """
    Bairro atendido + taxa de entrega.

    Taxa por bairro em vez de por distância (km): é como a maioria dos
    deliverys pequenos cobra, não depende de API de mapas paga e o cliente
    entende na hora quanto vai pagar.
    """

    __tablename__ = "delivery_zones"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    fee: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0"))
    # Tempo extra de deslocamento somado ao tempo de preparo na estimativa
    extra_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
