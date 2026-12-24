"""
Testes rodam contra um Postgres de verdade (banco *_test), não SQLite:
o projeto depende de JSONB, Sequence, enums e LISTEN/NOTIFY do Postgres.

    createdb delivery_test   (uma vez)
    pytest
"""

import os

os.environ["POSTGRES_DB"] = os.environ.get("TEST_POSTGRES_DB", "delivery_test")
os.environ["PAYMENT_PROVIDER"] = "fake"
os.environ.setdefault("SECRET_KEY", "chave-ficticia-de-teste-0123456789abcdef")

from collections.abc import AsyncGenerator  # noqa: E402
from decimal import Decimal  # noqa: E402

import pytest  # noqa: E402
import pytest_asyncio  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.core.rate_limit import limiter  # noqa: E402
from app.database.session import AsyncSessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models.menu import MenuCategory, MenuItem  # noqa: E402
from app.models.store import DeliveryZone, StoreSettings  # noqa: E402
from app.models.user import UserRole  # noqa: E402
from app.schemas.auth import UserCreate  # noqa: E402
from app.services.auth_service import AuthService  # noqa: E402

limiter.enabled = False

_TABLES = (
    "pix_charges, order_status_history, order_items, orders, coupons, customers, "
    "menu_items, menu_categories, delivery_zones, store_settings, users"
)


def pytest_collection_modifyitems(items):  # noqa: ANN001
    marker = pytest.mark.asyncio(loop_scope="session")
    for item in items:
        if pytest_asyncio.is_async_test(item):
            item.add_marker(marker, append=False)


@pytest.fixture(scope="session", autouse=True)
def _migrate() -> None:
    cfg = Config(os.path.join(os.path.dirname(__file__), "..", "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(os.path.dirname(__file__), "..", "alembic"))
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")


@pytest_asyncio.fixture(autouse=True)
async def _clean() -> AsyncGenerator[None, None]:
    async with AsyncSessionLocal() as s:
        await s.execute(text(f"TRUNCATE {_TABLES} RESTART IDENTITY CASCADE"))
        await s.execute(text("ALTER SEQUENCE order_code_seq RESTART WITH 1001"))
        await s.commit()
    yield


@pytest_asyncio.fixture
async def client() -> AsyncGenerator[AsyncClient, None]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


@pytest_asyncio.fixture
async def shop() -> dict:
    """Loja aberta, 1 bairro, cardápio com opções."""
    async with AsyncSessionLocal() as s:
        s.add(StoreSettings(id=1, name="Teste", min_order_value=Decimal("15.00"), accepts_pix_online=True,
                            prep_time_minutes=30, opening_hours={}))
        zone = DeliveryZone(name="Centro", fee=Decimal("5.00"), extra_minutes=10)
        cat = MenuCategory(name="Lanches")
        s.add_all([zone, cat])
        await s.flush()
        burger = MenuItem(
            category_id=cat.id, name="X-Burguer", price=Decimal("20.00"),
            option_groups=[
                {"id": "ponto", "name": "Ponto", "min": 1, "max": 1,
                 "options": [{"id": "mal", "name": "Mal", "price": "0"}, {"id": "bem", "name": "Bem", "price": "0"}]},
                {"id": "add", "name": "Adicionais", "min": 0, "max": 2,
                 "options": [{"id": "bacon", "name": "Bacon", "price": "4.00"},
                             {"id": "ovo", "name": "Ovo", "price": "2.50"},
                             {"id": "queijo", "name": "Queijo", "price": "3.00"}]},
            ],
        )
        soda = MenuItem(category_id=cat.id, name="Refri", price=Decimal("6.00"))
        sold_out = MenuItem(category_id=cat.id, name="Camarão", price=Decimal("60.00"), is_available=False)
        s.add_all([burger, soda, sold_out])
        await s.commit()
        return {"zone": str(zone.id), "burger": str(burger.id), "soda": str(soda.id), "sold_out": str(sold_out.id)}


async def _user(role: UserRole, email: str) -> None:
    async with AsyncSessionLocal() as s:
        await AuthService(s).create_user(UserCreate(name="Pessoa", email=email, password="senha12345", role=role))
        await s.commit()


async def _token(client: AsyncClient, email: str) -> dict:
    r = await client.post("/api/admin/auth/login", json={"email": email, "password": "senha12345"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest_asyncio.fixture
async def owner(client: AsyncClient) -> dict:
    await _user(UserRole.OWNER, "dono@t.com")
    return await _token(client, "dono@t.com")


@pytest_asyncio.fixture
async def attendant(client: AsyncClient) -> dict:
    await _user(UserRole.ATTENDANT, "atende@t.com")
    return await _token(client, "atende@t.com")


def checkout(shop: dict, **over) -> dict:  # noqa: ANN003
    body = {
        "fulfillment": "delivery",
        "customer_name": "Maria Souza",
        "customer_phone": "(84) 99999-8888",
        "address": {"zone_id": shop["zone"], "street": "Rua A", "number": "10"},
        "payment_method": "cash",
        "items": [
            {"menu_item_id": shop["burger"], "quantity": 2, "option_ids": ["bem", "bacon"]},
            {"menu_item_id": shop["soda"], "quantity": 1},
        ],
    }
    body.update(over)
    return body
