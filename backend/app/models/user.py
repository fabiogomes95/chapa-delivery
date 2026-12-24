"""Quem entra no painel, e o que cada papel pode fazer."""
import enum

from sqlalchemy import Enum, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, SoftDeleteMixin, TimestampMixin, UUIDMixin


class UserRole(str, enum.Enum):
    OWNER = "owner"          # tudo: cardápio, configurações, equipe, relatórios
    ATTENDANT = "attendant"  # só opera pedidos (aceitar, mudar status, cancelar)


class User(Base, UUIDMixin, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "users"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole, name="user_role_enum", values_callable=lambda x: [e.value for e in x]),
        nullable=False,
        default=UserRole.ATTENDANT,
    )
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
