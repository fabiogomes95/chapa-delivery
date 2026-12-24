"""Configurações da loja: horários, formas de pagamento e tipos de atendimento."""
import re
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

_HHMM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


class StoreSettingsBase(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    tagline: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=30)
    whatsapp: str | None = Field(default=None, max_length=20)
    address: str | None = Field(default=None, max_length=300)
    logo_url: str | None = Field(default=None, max_length=500)
    is_open: bool = True
    opening_hours: dict[str, list[list[str]]] = Field(default_factory=dict)
    closed_message: str | None = Field(default=None, max_length=500)
    min_order_value: Decimal = Field(default=Decimal("0"), ge=0, max_digits=10, decimal_places=2)
    prep_time_minutes: int = Field(default=30, ge=5, le=240)
    accepts_delivery: bool = True
    accepts_pickup: bool = True
    accepts_cash: bool = True
    accepts_card_on_delivery: bool = True
    accepts_pix_on_delivery: bool = True
    accepts_pix_online: bool = False

    @field_validator("whatsapp")
    @classmethod
    def _digits(cls, v: str | None) -> str | None:
        if v is None or v == "":
            return None
        digits = re.sub(r"\D", "", v)
        if not 10 <= len(digits) <= 13:
            raise ValueError("WhatsApp deve ter DDI+DDD+número, ex.: 5584999998888")
        return digits

    @field_validator("opening_hours")
    @classmethod
    def _hours(cls, v: dict[str, list[list[str]]]) -> dict[str, list[list[str]]]:
        for day, ranges in v.items():
            if day not in {str(i) for i in range(7)}:
                raise ValueError("Dias do horário devem ser '0' (segunda) a '6' (domingo)")
            for r in ranges:
                if len(r) != 2 or not all(_HHMM.match(t) for t in r):
                    raise ValueError("Cada intervalo deve ser [\"HH:MM\", \"HH:MM\"]")
                if r[0] == r[1]:
                    raise ValueError("Intervalo com início igual ao fim")
        return v


class StoreSettingsUpdate(StoreSettingsBase):
    pass


class StoreSettingsOut(StoreSettingsBase):
    model_config = ConfigDict(from_attributes=True)


class StoreOpenToggle(BaseModel):
    is_open: bool


class PublicStore(BaseModel):
    """O que a vitrine pública precisa — sem nada interno."""

    name: str
    tagline: str | None
    phone: str | None
    whatsapp: str | None
    address: str | None
    logo_url: str | None
    is_open_now: bool
    closed_message: str | None
    opening_hours: dict[str, list[list[str]]]
    min_order_value: Decimal
    prep_time_minutes: int
    accepts_delivery: bool
    accepts_pickup: bool
    payment_methods: list[str]


class ZoneIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    fee: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    extra_minutes: int = Field(default=0, ge=0, le=180)
    is_active: bool = True
    sort_order: int = 0


class ZoneOut(ZoneIn):
    model_config = ConfigDict(from_attributes=True)
    id: UUID


class PublicZone(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    fee: Decimal
    extra_minutes: int
