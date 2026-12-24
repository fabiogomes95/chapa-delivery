"""Injeção de dependências — mesmo desenho do BarrioERP (DBSession, CurrentUser,
variante por ?token= para o SSE), mais OwnerUser para rotas só do dono.
"""

from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jwt import PyJWTError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ForbiddenError
from app.core.security import decode_token
from app.database.session import get_db
from app.models.user import User, UserRole

# scope="function": grava e devolve a conexão ANTES de responder. No padrão ("request")
# o commit só aconteceria depois da resposta, e cada painel aberto no tempo real (SSE)
# seguraria uma conexão do banco o turno inteiro.
DBSession = Annotated[AsyncSession, Depends(get_db, scope="function")]

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/admin/auth/login")

_UNAUTH = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Sessão expirada — faça login de novo.",
    headers={"WWW-Authenticate": "Bearer"},
)


async def _load_user(token: str, session: AsyncSession) -> User:
    try:
        payload = decode_token(token)
        if payload.get("type") != "access":
            raise _UNAUTH
        user_id = UUID(payload["sub"])
    except (PyJWTError, KeyError, ValueError):
        raise _UNAUTH
    user = await session.get(User, user_id)
    if user is None or not user.is_active or user.deleted_at is not None:
        raise _UNAUTH
    return user


async def get_current_user(token: Annotated[str, Depends(oauth2_scheme)], session: DBSession) -> User:
    return await _load_user(token, session)


async def get_current_user_sse(token: str, session: DBSession) -> User:
    """EventSource não manda header Authorization, então o token vem em ?token=."""
    return await _load_user(token, session)


async def get_owner(user: Annotated[User, Depends(get_current_user)]) -> User:
    if user.role != UserRole.OWNER:
        raise ForbiddenError("Só o dono pode fazer isso.")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
CurrentUserSSE = Annotated[User, Depends(get_current_user_sse)]
OwnerUser = Annotated[User, Depends(get_owner)]
