"""Ponto de entrada da API.

    /api/public/*  → loja do cliente (sem login, com rate limit)
    /api/admin/*   → painel do restaurante (JWT)
    /*             → SPA do frontend (se frontend/dist existir — produção num container só)
"""

import asyncio
import contextlib
import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from sqlalchemy.exc import IntegrityError

from app.api import public
from app.api.admin import auth as admin_auth
from app.api.admin import catalog as admin_catalog
from app.api.admin import coupons as admin_coupons
from app.api.admin import orders as admin_orders
from app.core import events
from app.core.config import settings
from app.core.exceptions import (
    AuthenticationError,
    BusinessRuleError,
    ConflictError,
    DeliveryError,
    ForbiddenError,
    NotFoundError,
    OptimisticLockError,
    PaymentGatewayError,
)
from app.core.rate_limit import limiter
from app.database.session import AsyncSessionLocal
from app.payments import get_gateway
from app.services.auth_service import AuthService
from app.services.payment_service import PaymentService
from app.services.store_service import StoreService

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("delivery")


async def _expire_pix_loop() -> None:
    """A cada minuto, cancela pedidos cujo Pix venceu sem pagamento."""
    while True:
        await asyncio.sleep(60)
        try:
            async with AsyncSessionLocal() as session:
                n = await PaymentService(session).expire_stale()
                await session.commit()
                if n:
                    logger.info("%d pedido(s) cancelado(s) por Pix vencido", n)
        except Exception:
            logger.exception("Falha no job de expiração de Pix")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    if settings.is_production and settings.PAYMENT_PROVIDER == "fake":
        raise RuntimeError("PAYMENT_PROVIDER=fake não pode rodar em produção")
    if settings.is_production and settings.SECRET_KEY.startswith("troque-por"):
        raise RuntimeError("Troque a SECRET_KEY de exemplo do .env antes de rodar em produção")
    get_gateway()  # configuração incompleta do gateway aparece agora, e não no primeiro pedido

    async with AsyncSessionLocal() as session:
        await StoreService(session).get()  # garante a linha de configuração
        await AuthService(session).bootstrap_owner()
        await session.commit()

    await events.start_listener()
    job = asyncio.create_task(_expire_pix_loop())
    yield
    job.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await job
    await events.stop_listener()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None,
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

api = APIRouter(prefix="/api")
api.include_router(public.router)
admin = APIRouter(prefix="/admin")
admin.include_router(admin_auth.router)
admin.include_router(admin_catalog.router)
admin.include_router(admin_coupons.router)
admin.include_router(admin_orders.router)
api.include_router(admin)
app.include_router(api)


_STATUS = {
    AuthenticationError: 401,
    ForbiddenError: 403,
    NotFoundError: 404,
    ConflictError: 409,
    OptimisticLockError: 409,
    BusinessRuleError: 422,
    PaymentGatewayError: 502,
}


@app.exception_handler(DeliveryError)
async def domain_error(request: Request, exc: DeliveryError) -> JSONResponse:
    code = next((s for cls, s in _STATUS.items() if isinstance(exc, cls)), 400)
    return JSONResponse(status_code=code, content={"error": exc.code, "message": exc.message})


@app.exception_handler(IntegrityError)
async def integrity_error(request: Request, exc: IntegrityError) -> JSONResponse:
    """Duas pessoas gravaram a mesma coisa ao mesmo tempo (ex.: cupom com o mesmo código)."""
    logger.warning("Gravação recusada pelo banco: %s", exc.orig)
    return JSONResponse(
        status_code=409,
        content={"error": "CONFLICT", "message": "Esse registro já existe ou acabou de mudar. Recarregue e tente de novo."},
    )


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "version": settings.APP_VERSION}


# ── SPA (produção: um container serve API + frontend) ──
_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if _DIST.exists():
    app.mount("/assets", StaticFiles(directory=_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa(full_path: str) -> FileResponse:
        if full_path.startswith("api/"):
            raise NotFoundError("Rota", "/" + full_path)
        candidate = _DIST / full_path
        if full_path and candidate.is_file() and _DIST in candidate.resolve().parents:
            return FileResponse(candidate)
        return FileResponse(_DIST / "index.html")
