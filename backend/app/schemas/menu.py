"""Cardápio: categorias, itens e grupos de opções."""
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class MenuOption(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=100)
    price: Decimal = Field(default=Decimal("0"), ge=0, max_digits=10, decimal_places=2)


class MenuOptionGroup(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=100)
    min: int = Field(default=0, ge=0)
    max: int = Field(default=1, ge=1)
    options: list[MenuOption] = Field(min_length=1)

    @model_validator(mode="after")
    def _check_limits(self) -> "MenuOptionGroup":
        if self.min > self.max:
            raise ValueError(f"Grupo '{self.name}': mínimo maior que máximo")
        if self.min > len(self.options):
            raise ValueError(f"Grupo '{self.name}': mínimo maior que a quantidade de opções")
        ids = [o.id for o in self.options]
        if len(ids) != len(set(ids)):
            raise ValueError(f"Grupo '{self.name}': ids de opção repetidos")
        return self


def _check_group_ids(groups: list[MenuOptionGroup]) -> None:
    gids = [g.id for g in groups]
    oids = [o.id for g in groups for o in g.options]
    if len(gids) != len(set(gids)) or len(oids) != len(set(oids)):
        raise ValueError("ids de grupos/opções precisam ser únicos dentro do item")


# ── Categorias ────────────────────────────────────────────────────────────────

class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    sort_order: int = 0
    is_active: bool = True


class CategoryOut(CategoryIn):
    model_config = ConfigDict(from_attributes=True)
    id: UUID


# ── Itens ─────────────────────────────────────────────────────────────────────

class ItemIn(BaseModel):
    category_id: UUID
    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    price: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    image_url: str | None = Field(default=None, max_length=500)
    sort_order: int = 0
    is_active: bool = True
    is_available: bool = True
    option_groups: list[MenuOptionGroup] = Field(default_factory=list)

    @model_validator(mode="after")
    def _unique_ids(self) -> "ItemIn":
        _check_group_ids(self.option_groups)
        return self


class ItemAvailabilityIn(BaseModel):
    is_available: bool


class ItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    category_id: UUID
    name: str
    description: str | None
    price: Decimal
    image_url: str | None
    sort_order: int
    is_active: bool
    is_available: bool
    option_groups: list[MenuOptionGroup]
    updated_at: datetime


# ── Cardápio público ──────────────────────────────────────────────────────────

class PublicItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    description: str | None
    price: Decimal
    image_url: str | None
    is_available: bool
    option_groups: list[MenuOptionGroup]


class PublicCategory(BaseModel):
    id: UUID
    name: str
    description: str | None
    items: list[PublicItem]
