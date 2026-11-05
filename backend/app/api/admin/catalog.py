"""Cardápio, bairros e configurações da loja (dono), mais esgotar/abrir/fechar (equipe)."""

from uuid import UUID

from fastapi import APIRouter

from app.api.deps import CurrentUser, DBSession, OwnerUser
from app.schemas.menu import CategoryIn, CategoryOut, ItemAvailabilityIn, ItemIn, ItemOut
from app.schemas.store import StoreOpenToggle, StoreSettingsOut, StoreSettingsUpdate, ZoneIn, ZoneOut
from app.services.menu_service import MenuService
from app.services.store_service import StoreService

router = APIRouter(tags=["painel: cardápio e loja"])


# ── Loja ──

@router.get("/store", response_model=StoreSettingsOut)
async def get_store(_: CurrentUser, session: DBSession):
    return await StoreService(session).get()


@router.put("/store", response_model=StoreSettingsOut)
async def update_store(body: StoreSettingsUpdate, _: OwnerUser, session: DBSession):
    return await StoreService(session).update(body)


@router.post("/store/open", response_model=StoreSettingsOut)
async def toggle_open(body: StoreOpenToggle, _: CurrentUser, session: DBSession):
    """Atendente também pode fechar a loja numa emergência (cozinha lotada, acabou o gás)."""
    return await StoreService(session).set_open(body.is_open)


# ── Bairros ──

@router.get("/zones", response_model=list[ZoneOut])
async def list_zones(_: CurrentUser, session: DBSession):
    return await StoreService(session).list_zones()


@router.post("/zones", response_model=ZoneOut, status_code=201)
async def create_zone(body: ZoneIn, _: OwnerUser, session: DBSession):
    return await StoreService(session).create_zone(body)


@router.put("/zones/{zone_id}", response_model=ZoneOut)
async def update_zone(zone_id: UUID, body: ZoneIn, _: OwnerUser, session: DBSession):
    return await StoreService(session).update_zone(zone_id, body)


@router.delete("/zones/{zone_id}", status_code=204)
async def delete_zone(zone_id: UUID, _: OwnerUser, session: DBSession) -> None:
    await StoreService(session).delete_zone(zone_id)


# ── Categorias ──

@router.get("/menu/categories", response_model=list[CategoryOut])
async def list_categories(_: CurrentUser, session: DBSession):
    return await MenuService(session).list_categories()


@router.post("/menu/categories", response_model=CategoryOut, status_code=201)
async def create_category(body: CategoryIn, _: OwnerUser, session: DBSession):
    return await MenuService(session).create_category(body)


@router.put("/menu/categories/{category_id}", response_model=CategoryOut)
async def update_category(category_id: UUID, body: CategoryIn, _: OwnerUser, session: DBSession):
    return await MenuService(session).update_category(category_id, body)


@router.delete("/menu/categories/{category_id}", status_code=204)
async def delete_category(category_id: UUID, _: OwnerUser, session: DBSession) -> None:
    await MenuService(session).delete_category(category_id)


# ── Itens ──

@router.get("/menu/items", response_model=list[ItemOut])
async def list_items(_: CurrentUser, session: DBSession):
    return await MenuService(session).list_items()


@router.post("/menu/items", response_model=ItemOut, status_code=201)
async def create_item(body: ItemIn, _: OwnerUser, session: DBSession):
    return await MenuService(session).create_item(body)


@router.put("/menu/items/{item_id}", response_model=ItemOut)
async def update_item(item_id: UUID, body: ItemIn, _: OwnerUser, session: DBSession):
    return await MenuService(session).update_item(item_id, body)


@router.patch("/menu/items/{item_id}/availability", response_model=ItemOut)
async def set_availability(item_id: UUID, body: ItemAvailabilityIn, _: CurrentUser, session: DBSession):
    """Esgotou → atendente marca na hora, sem precisar do dono."""
    return await MenuService(session).set_availability(item_id, body.is_available)


@router.delete("/menu/items/{item_id}", status_code=204)
async def delete_item(item_id: UUID, _: OwnerUser, session: DBSession) -> None:
    await MenuService(session).delete_item(item_id)
