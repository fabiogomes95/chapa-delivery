"""Login do painel e cadastro da equipe. Só o dono lista, cria e altera usuários."""
from uuid import UUID

from fastapi import APIRouter, Request

from app.api.deps import CurrentUser, DBSession, OwnerUser
from app.core.rate_limit import limiter
from app.schemas.auth import LoginIn, TokenOut, UserCreate, UserOut, UserUpdate
from app.services.auth_service import AuthService

router = APIRouter(tags=["painel: acesso"])


@router.post("/auth/login", response_model=TokenOut)
@limiter.limit("10/minute")
async def login(request: Request, body: LoginIn, session: DBSession) -> TokenOut:
    return await AuthService(session).login(body.email, body.password)


@router.get("/auth/me", response_model=UserOut)
async def me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)


@router.get("/users", response_model=list[UserOut])
async def list_users(_: OwnerUser, session: DBSession) -> list:
    return await AuthService(session).list_users()


@router.post("/users", response_model=UserOut, status_code=201)
async def create_user(body: UserCreate, _: OwnerUser, session: DBSession) -> UserOut:
    return UserOut.model_validate(await AuthService(session).create_user(body))


@router.patch("/users/{user_id}", response_model=UserOut)
async def update_user(user_id: UUID, body: UserUpdate, owner: OwnerUser, session: DBSession) -> UserOut:
    return UserOut.model_validate(await AuthService(session).update_user(user_id, body, owner))
