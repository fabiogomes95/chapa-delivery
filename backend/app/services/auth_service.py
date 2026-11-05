"""
app/services/auth_service.py

Login do painel e gestão da equipe. Sem multi-tenant: um único estabelecimento,
então o JWT carrega só o usuário e o papel.
"""

import logging
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import AuthenticationError, BusinessRuleError, ConflictError, NotFoundError
from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User, UserRole
from app.schemas.auth import TokenOut, UserCreate, UserOut, UserUpdate

logger = logging.getLogger(__name__)

# Hash fixo usado quando o e-mail não existe, para o tempo de resposta do
# login ser o mesmo com e sem usuário (não dá pra descobrir e-mails pelo tempo).
_DUMMY_HASH = hash_password("dummy-password-for-timing")


class AuthService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def _by_email(self, email: str) -> User | None:
        stmt = select(User).where(func.lower(User.email) == email.lower(), User.deleted_at.is_(None))
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def login(self, email: str, password: str) -> TokenOut:
        user = await self._by_email(email)
        if user is None:
            verify_password(password, _DUMMY_HASH)
            raise AuthenticationError()
        if not verify_password(password, user.password_hash) or not user.is_active:
            raise AuthenticationError()
        token = create_access_token(user.id, {"role": user.role.value})
        return TokenOut(access_token=token, user=UserOut.model_validate(user))

    async def list_users(self) -> list[User]:
        stmt = select(User).where(User.deleted_at.is_(None)).order_by(User.name)
        return list((await self.session.execute(stmt)).scalars())

    async def create_user(self, data: UserCreate) -> User:
        if await self._by_email(data.email):
            raise ConflictError("Já existe um usuário com esse e-mail.")
        user = User(
            name=data.name,
            email=data.email.lower(),
            password_hash=hash_password(data.password),
            role=data.role,
        )
        self.session.add(user)
        await self.session.flush()
        await self.session.refresh(user)
        return user

    async def _active_owners(self) -> int:
        stmt = select(func.count()).select_from(User).where(
            User.role == UserRole.OWNER, User.is_active.is_(True), User.deleted_at.is_(None)
        )
        return (await self.session.execute(stmt)).scalar_one()

    async def update_user(self, user_id: UUID, data: UserUpdate, acting: User) -> User:
        user = await self.session.get(User, user_id)
        if user is None or user.deleted_at is not None:
            raise NotFoundError("Usuário", user_id)

        demoting = user.role == UserRole.OWNER and (
            (data.role is not None and data.role != UserRole.OWNER) or data.is_active is False
        )
        if demoting and await self._active_owners() <= 1:
            raise BusinessRuleError("A loja precisa de pelo menos um dono ativo.")

        if data.name is not None:
            user.name = data.name
        if data.role is not None:
            user.role = data.role
        if data.is_active is not None:
            user.is_active = data.is_active
        if data.password:
            user.password_hash = hash_password(data.password)
        await self.session.flush()
        await self.session.refresh(user)
        return user

    async def bootstrap_owner(self) -> None:
        """Na primeira subida, cria o dono a partir do .env (se ainda não houver usuários)."""
        count = (await self.session.execute(select(func.count()).select_from(User))).scalar_one()
        if count:
            return
        if not (settings.BOOTSTRAP_OWNER_EMAIL and settings.BOOTSTRAP_OWNER_PASSWORD):
            logger.warning(
                "Nenhum usuário cadastrado. Defina BOOTSTRAP_OWNER_EMAIL e BOOTSTRAP_OWNER_PASSWORD no .env "
                "ou rode: python -m app.cli create-owner"
            )
            return
        await self.create_user(
            UserCreate(
                name=settings.BOOTSTRAP_OWNER_NAME,
                email=settings.BOOTSTRAP_OWNER_EMAIL,
                password=settings.BOOTSTRAP_OWNER_PASSWORD,
                role=UserRole.OWNER,
            )
        )
        logger.info("Dono criado: %s", settings.BOOTSTRAP_OWNER_EMAIL)
