"""
app/cli.py

Utilitários de linha de comando.

    python -m app.cli create-owner "Nome" email@loja.com senha123
    python -m app.cli seed-demo        # cardápio da BPM Burger, bairros e horário de exemplo
"""

import asyncio
import sys
from decimal import Decimal

from sqlalchemy import func, select

from app.database.session import AsyncSessionLocal
from app.models.menu import MenuCategory, MenuItem
from app.models.store import DeliveryZone
from app.models.user import UserRole
from app.schemas.auth import UserCreate
from app.services.auth_service import AuthService
from app.services.store_service import StoreService


async def create_owner(name: str, email: str, password: str) -> None:
    async with AsyncSessionLocal() as session:
        user = await AuthService(session).create_user(
            UserCreate(name=name, email=email, password=password, role=UserRole.OWNER)
        )
        await session.commit()
        print(f"Dono criado: {user.email}")


def _g(gid: str, name: str, mn: int, mx: int, *opts: tuple[str, str, str]) -> dict:
    return {
        "id": gid,
        "name": name,
        "min": mn,
        "max": mx,
        "options": [{"id": oid, "name": n, "price": p} for oid, n, p in opts],
    }


def _combo(extra: str) -> dict:
    """
    Cada burger tem preço avulso e preço de combo. Em vez de 8 itens repetidos no
    cardápio, o combo é uma escolha obrigatória do próprio burger — o cliente vê
    um card só por lanche e decide na hora de montar.
    """
    return _g("combo", "Como você quer?", 1, 1,
              ("so-burger", "Só o burguer", "0"),
              ("combo", "Combo com batata e refri", extra))


# Cardápio real da BPM Burger (arte "Burguer Day", nov/2026). Preço do combo = preço + extra.
BPM_BURGERS = [
    ("Burguer Salad", "Pão brioche caseiro, blend 150g, queijo cheddar, cebola, picles, tomate, "
     "alface americana e maionese proteica.", "25.50", "4.50"),
    ("Burguer Classic", "Pão brioche, blend 150g, queijo cheddar, bacon e maionese da casa.", "30.00", "5.00"),
    ("Premium Burguer", "Pão brioche, blend 150g, queijo cheddar, cebola caramelizada, bacon e barbecue.",
     "35.00", "5.00"),
    ("Supreme Burguer Duplo", "Pão brioche, duas carnes blend, cheddar duplo, cebola caramelizada, "
     "bacon e barbecue.", "45.00", "5.00"),
]


async def add_menu(session) -> None:  # noqa: ANN001
    burgers = MenuCategory(name="Burguers", sort_order=0)
    session.add(burgers)
    await session.flush()
    session.add_all([
        MenuItem(category_id=burgers.id, name=name, description=desc, price=Decimal(price),
                 sort_order=i, option_groups=[_combo(extra)],
                 # recortes da arte "Burguer Day", servidos pelo frontend (frontend/public/cardapio)
                 image_url=f"/cardapio/{name.lower().replace(' ', '-')}.webp")
        for i, (name, desc, price, extra) in enumerate(BPM_BURGERS)
    ])
    await session.flush()


async def seed_demo() -> None:
    async with AsyncSessionLocal() as session:
        if (await session.execute(select(func.count()).select_from(MenuItem))).scalar_one():
            print("Já existe cardápio — seed ignorado.")
            return

        store = await StoreService(session).get()
        store.name = "BPM Burger"
        store.tagline = "O ritmo do sabor começa aqui"
        store.whatsapp = None
        store.min_order_value = Decimal("0")
        store.prep_time_minutes = 35
        # Pix na hora só depois que a loja tiver conta no gateway (ver README → Pix real)
        store.accepts_pix_online = False
        store.opening_hours = {}  # sem restrição de horário no demo (só o interruptor manual)

        # Bairros de exemplo — troque pelos bairros reais atendidos em Painel → Bairros
        for i, (name, fee, extra) in enumerate(
            [("Centro", "5.00", 0), ("Jardim América", "6.00", 5), ("Santa Efigênia", "7.00", 10), ("Vila Nova", "9.00", 15)]
        ):
            session.add(DeliveryZone(name=name, fee=Decimal(fee), extra_minutes=extra, sort_order=i))

        await add_menu(session)
        await session.commit()
        print("Dados criados: cardápio da BPM Burger e 4 bairros de exemplo.")


def main() -> None:
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "create-owner" and len(sys.argv) == 5:
        asyncio.run(create_owner(*sys.argv[2:5]))
    elif cmd == "seed-demo":
        asyncio.run(seed_demo())
    else:
        print(__doc__)
        sys.exit(1)


if __name__ == "__main__":
    main()
