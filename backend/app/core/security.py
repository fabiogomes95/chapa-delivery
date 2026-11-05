"""
app/core/security.py

Hash de senha (bcrypt) e JWT — copiado do BarrioERP, sem refresh token
(o painel usa um token de turno, ver ACCESS_TOKEN_EXPIRE_MINUTES).
"""

import secrets
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from jose import jwt
from passlib.context import CryptContext

from app.core.config import settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(plain: str) -> str:
    return pwd_context.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)


def create_access_token(subject: UUID, extra: dict[str, Any] | None = None) -> str:
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": str(subject),
        "exp": now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        "iat": now,
        "type": "access",
    }
    if extra:
        payload.update(extra)
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_token(token: str) -> dict[str, Any]:
    return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])


def new_tracking_token() -> str:
    """
    Token do link público de acompanhamento (/pedido/<token>).

    É o que impede um cliente de ver o pedido de outro: o código curto (#1042)
    é sequencial e adivinhável, o token não (128 bits aleatórios).
    """
    return secrets.token_urlsafe(16)
