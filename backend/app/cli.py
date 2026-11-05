"""
app/cli.py

Utilitários de linha de comando.

    python -m app.cli create-owner "Nome" email@loja.com senha123
    python -m app.cli seed-demo        # cardápio, bairros e horário de exemplo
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


async def seed_demo() -> None:
    async with AsyncSessionLocal() as session:
        if (await session.execute(select(func.count()).select_from(MenuItem))).scalar_one():
            print("Já existe cardápio — seed ignorado.")
            return

        store = await StoreService(session).get()
        store.name = "Bpm Burguer"
        store.tagline = "Hambúrguer artesanal na chapa"
        store.whatsapp = None
        store.min_order_value = Decimal("25.00")
        store.prep_time_minutes = 35
        store.accepts_pix_online = True
        store.opening_hours = {}  # sem restrição de horário no demo (só o interruptor manual)

        # Bairros de exemplo — troque pelos bairros reais atendidos em Painel → Bairros
        for i, (name, fee, extra) in enumerate(
            [("Centro", "5.00", 0), ("Jardim América", "6.00", 5), ("Santa Efigênia", "7.00", 10), ("Vila Nova", "9.00", 15)]
        ):
            session.add(DeliveryZone(name=name, fee=Decimal(fee), extra_minutes=extra, sort_order=i))

        burgers = MenuCategory(name="Burgers", sort_order=0)
        combos = MenuCategory(name="Combos", description="Burger + fritas + bebida", sort_order=1)
        acomp = MenuCategory(name="Acompanhamentos", sort_order=2)
        bebidas = MenuCategory(name="Bebidas", sort_order=3)
        session.add_all([burgers, combos, acomp, bebidas])
        await session.flush()

        ponto = _g("ponto", "Ponto da carne", 1, 1, ("mal", "Mal passado", "0"), ("ao", "Ao ponto", "0"), ("bem", "Bem passado", "0"))
        pao = _g("pao", "Pão", 1, 1, ("brioche", "Brioche", "0"), ("australiano", "Australiano", "2.00"), ("sem-gluten", "Sem glúten", "4.00"))
        adicionais = _g(
            "add", "Adicionais", 0, 5,
            ("bacon", "Bacon", "5.00"), ("blend", "Blend extra 150g", "10.00"), ("cheddar", "Cheddar", "4.00"),
            ("ovo", "Ovo", "3.00"), ("cebola", "Cebola caramelizada", "4.00"),
        )
        bebida_combo = _g("bebida", "Bebida", 1, 1, ("cola", "Refri lata cola", "0"), ("guarana", "Guaraná lata", "0"), ("suco", "Suco 300ml", "3.00"))
        batata = _g("batata", "Fritas", 1, 1, ("tradicional", "Tradicional", "0"), ("rustica", "Rústica com páprica", "3.00"))
        molhos = _g("molho", "Molhos", 0, 2, ("barb", "Barbecue", "0"), ("maionese", "Maionese verde", "0"), ("cheddar-m", "Cheddar cremoso", "4.00"))
        session.add_all([
            MenuItem(category_id=burgers.id, name="Bpm Clássico", description="Blend 150g, queijo prato, alface, tomate e molho da casa",
                     price=Decimal("28.90"), sort_order=0, option_groups=[ponto, pao, adicionais]),
            MenuItem(category_id=burgers.id, name="Bpm Bacon", description="Blend 150g, cheddar, bacon crocante e cebola caramelizada",
                     price=Decimal("34.90"), sort_order=1, option_groups=[ponto, pao, adicionais]),
            MenuItem(category_id=burgers.id, name="Smash Duplo", description="Dois smash de 90g, queijo prato duplo e picles",
                     price=Decimal("32.90"), sort_order=2, option_groups=[pao, adicionais]),
            MenuItem(category_id=burgers.id, name="Queijo Canastra", description="Blend 180g, queijo canastra derretido e geleia de pimenta",
                     price=Decimal("39.90"), sort_order=3, option_groups=[ponto, pao, adicionais]),
            MenuItem(category_id=burgers.id, name="Frango Crispy", description="Sobrecoxa empanada, maionese verde e repolho roxo",
                     price=Decimal("29.90"), sort_order=4, option_groups=[pao, adicionais], is_available=False),
            MenuItem(category_id=combos.id, name="Combo Clássico", description="Bpm Clássico + fritas + bebida",
                     price=Decimal("42.90"), sort_order=0, option_groups=[ponto, batata, bebida_combo]),
            MenuItem(category_id=combos.id, name="Combo Bacon", description="Bpm Bacon + fritas + bebida",
                     price=Decimal("48.90"), sort_order=1, option_groups=[ponto, batata, bebida_combo]),
            MenuItem(category_id=acomp.id, name="Batata frita", description="300g, sal e alecrim",
                     price=Decimal("18.00"), sort_order=0, option_groups=[molhos]),
            MenuItem(category_id=acomp.id, name="Onion rings", description="10 anéis empanados",
                     price=Decimal("22.00"), sort_order=1, option_groups=[molhos]),
            MenuItem(category_id=bebidas.id, name="Refrigerante lata", price=Decimal("7.00"), sort_order=0,
                     option_groups=[_g("sabor", "Sabor", 1, 1, ("cola", "Cola", "0"), ("cola-zero", "Cola zero", "0"), ("guarana", "Guaraná", "0"))]),
            MenuItem(category_id=bebidas.id, name="Milkshake 400ml", price=Decimal("19.00"), sort_order=1,
                     option_groups=[_g("sabor-shake", "Sabor", 1, 1, ("chocolate", "Chocolate", "0"), ("morango", "Morango", "0"), ("doce-leite", "Doce de leite", "0"))]),
            MenuItem(category_id=bebidas.id, name="Água mineral", price=Decimal("5.00"), sort_order=2),
        ])
        await session.commit()
        print("Dados de demonstração criados (cardápio, 4 bairros, Pix online ligado).")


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
