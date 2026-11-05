"""
app/services/menu_service.py

CRUD do cardápio + montagem do cardápio público.
"""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundError
from app.models.menu import MenuCategory, MenuItem
from app.schemas.menu import CategoryIn, ItemIn, PublicCategory, PublicItem


class MenuService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    # ── Categorias ──

    async def list_categories(self) -> list[MenuCategory]:
        stmt = (
            select(MenuCategory)
            .where(MenuCategory.deleted_at.is_(None))
            .order_by(MenuCategory.sort_order, MenuCategory.name)
        )
        return list((await self.session.execute(stmt)).scalars())

    async def get_category(self, category_id: UUID) -> MenuCategory:
        cat = await self.session.get(MenuCategory, category_id)
        if cat is None or cat.deleted_at is not None:
            raise NotFoundError("Categoria", category_id)
        return cat

    async def create_category(self, data: CategoryIn) -> MenuCategory:
        cat = MenuCategory(**data.model_dump())
        self.session.add(cat)
        await self.session.flush()
        await self.session.refresh(cat)
        return cat

    async def update_category(self, category_id: UUID, data: CategoryIn) -> MenuCategory:
        cat = await self.get_category(category_id)
        for k, v in data.model_dump().items():
            setattr(cat, k, v)
        await self.session.flush()
        await self.session.refresh(cat)
        return cat

    async def delete_category(self, category_id: UUID) -> None:
        """Soft delete em cascata — mesma regra do BarrioERP."""
        cat = await self.get_category(category_id)
        cat.soft_delete()
        items = await self.session.execute(
            select(MenuItem).where(MenuItem.category_id == category_id, MenuItem.deleted_at.is_(None))
        )
        for item in items.scalars():
            item.soft_delete()
        await self.session.flush()

    # ── Itens ──

    async def list_items(self) -> list[MenuItem]:
        stmt = (
            select(MenuItem)
            .where(MenuItem.deleted_at.is_(None))
            .order_by(MenuItem.category_id, MenuItem.sort_order, MenuItem.name)
        )
        return list((await self.session.execute(stmt)).scalars())

    async def get_item(self, item_id: UUID) -> MenuItem:
        item = await self.session.get(MenuItem, item_id)
        if item is None or item.deleted_at is not None:
            raise NotFoundError("Item", item_id)
        return item

    async def create_item(self, data: ItemIn) -> MenuItem:
        await self.get_category(data.category_id)
        item = MenuItem(**data.model_dump(mode="json"))
        item.category_id = data.category_id
        item.price = data.price
        self.session.add(item)
        await self.session.flush()
        await self.session.refresh(item)
        return item

    async def update_item(self, item_id: UUID, data: ItemIn) -> MenuItem:
        item = await self.get_item(item_id)
        await self.get_category(data.category_id)
        dumped = data.model_dump(mode="json")
        for k, v in dumped.items():
            setattr(item, k, v)
        item.category_id = data.category_id
        item.price = data.price
        await self.session.flush()
        await self.session.refresh(item)
        return item

    async def set_availability(self, item_id: UUID, is_available: bool) -> MenuItem:
        item = await self.get_item(item_id)
        item.is_available = is_available
        await self.session.flush()
        await self.session.refresh(item)
        return item

    async def delete_item(self, item_id: UUID) -> None:
        item = await self.get_item(item_id)
        item.soft_delete()
        await self.session.flush()

    # ── Público ──

    async def public_menu(self) -> list[PublicCategory]:
        """
        Só categorias/itens ativos. Itens esgotados (is_available=False)
        continuam aparecendo, marcados — o cliente vê que existe e volta outro dia.
        Categorias sem nenhum item ativo somem.
        """
        cats = [c for c in await self.list_categories() if c.is_active]
        items = [i for i in await self.list_items() if i.is_active]
        by_cat: dict[UUID, list[MenuItem]] = {}
        for i in items:
            by_cat.setdefault(i.category_id, []).append(i)
        out: list[PublicCategory] = []
        for c in cats:
            its = by_cat.get(c.id, [])
            if its:
                out.append(
                    PublicCategory(
                        id=c.id,
                        name=c.name,
                        description=c.description,
                        items=[PublicItem.model_validate(i) for i in its],
                    )
                )
        return out
