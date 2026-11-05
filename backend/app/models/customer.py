"""
app/models/customer.py

Cliente identificado pelo telefone — sem cadastro/senha.

O cliente não cria conta: na finalização ele informa nome e telefone, e o
backend faz upsert por telefone. Serve pra duas coisas: o painel mostrar
"cliente recorrente, 7º pedido" e o checkout pré-preencher o último endereço
(o navegador guarda o telefone no localStorage).
"""

from sqlalchemy import Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, UUIDMixin


class Customer(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "customers"

    # Só dígitos, com DDD (ex.: 84999998888)
    phone: Mapped[str] = mapped_column(String(20), nullable=False, unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    last_address: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    orders_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
