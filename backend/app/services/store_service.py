"""
app/services/store_service.py

Configurações da loja, horário de funcionamento e zonas de entrega.
"""

from datetime import datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import BusinessRuleError, NotFoundError
from app.models.order import PaymentMethod
from app.models.store import DeliveryZone, StoreSettings
from app.payments import pix_online_available
from app.schemas.store import StoreSettingsUpdate, ZoneIn


def _t(s: str) -> time:
    h, m = s.split(":")
    return time(int(h), int(m))


def is_within_hours(opening_hours: dict, now: datetime) -> bool:
    """
    True se `now` (já no fuso da loja) cai em algum intervalo de funcionamento.

    Intervalos que cruzam a meia-noite ("18:00"→"02:00") são tratados olhando
    também o dia ANTERIOR: sábado 01:30 está dentro do turno que começou sexta.
    Horário vazio ({}) = sem restrição de horário (só o interruptor manual vale).
    """
    if not opening_hours:
        return True
    current = now.time()

    for ranges in opening_hours.get(str(now.weekday()), []):
        start, end = _t(ranges[0]), _t(ranges[1])
        if start < end and start <= current < end:
            return True
        if start > end and current >= start:  # começa hoje e vira a noite
            return True

    yesterday = (now - timedelta(days=1)).weekday()
    for ranges in opening_hours.get(str(yesterday), []):
        start, end = _t(ranges[0]), _t(ranges[1])
        if start > end and current < end:  # turno de ontem que atravessou a meia-noite
            return True
    return False


def now_local() -> datetime:
    return datetime.now(ZoneInfo(settings.TIMEZONE))


def is_open_now(store: StoreSettings, now: datetime | None = None) -> bool:
    return store.is_open and is_within_hours(store.opening_hours or {}, now or now_local())


def accepted_payment_methods(store: StoreSettings) -> list[PaymentMethod]:
    methods: list[PaymentMethod] = []
    # Mesmo que a chave esteja ligada no banco, sem gateway o Pix na hora não aparece:
    # o cliente nunca chega numa tela de Pix que não tem como ser gerado.
    if store.accepts_pix_online and pix_online_available():
        methods.append(PaymentMethod.PIX_ONLINE)
    if store.accepts_pix_on_delivery:
        methods.append(PaymentMethod.PIX_ON_DELIVERY)
    if store.accepts_card_on_delivery:
        methods.append(PaymentMethod.CARD_ON_DELIVERY)
    if store.accepts_cash:
        methods.append(PaymentMethod.CASH)
    return methods


class StoreService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self) -> StoreSettings:
        store = await self.session.get(StoreSettings, 1)
        if store is None:
            store = StoreSettings(id=1)
            self.session.add(store)
            await self.session.flush()
            await self.session.refresh(store)
        return store

    async def update(self, data: StoreSettingsUpdate) -> StoreSettings:
        if data.accepts_pix_online and not pix_online_available():
            raise BusinessRuleError(
                "Pix na hora precisa de um gateway de pagamento configurado no servidor. "
                "Por enquanto, use Pix na entrega."
            )
        store = await self.get()
        for k, v in data.model_dump().items():
            setattr(store, k, v)
        await self.session.flush()
        await self.session.refresh(store)
        return store

    async def set_open(self, is_open: bool) -> StoreSettings:
        store = await self.get()
        store.is_open = is_open
        await self.session.flush()
        await self.session.refresh(store)
        return store

    # ── Zonas ──

    async def list_zones(self, only_active: bool = False) -> list[DeliveryZone]:
        stmt = select(DeliveryZone).where(DeliveryZone.deleted_at.is_(None))
        if only_active:
            stmt = stmt.where(DeliveryZone.is_active.is_(True))
        stmt = stmt.order_by(DeliveryZone.sort_order, DeliveryZone.name)
        return list((await self.session.execute(stmt)).scalars())

    async def get_zone(self, zone_id: UUID) -> DeliveryZone:
        zone = await self.session.get(DeliveryZone, zone_id)
        if zone is None or zone.deleted_at is not None:
            raise NotFoundError("Bairro", zone_id)
        return zone

    async def create_zone(self, data: ZoneIn) -> DeliveryZone:
        zone = DeliveryZone(**data.model_dump())
        self.session.add(zone)
        await self.session.flush()
        await self.session.refresh(zone)
        return zone

    async def update_zone(self, zone_id: UUID, data: ZoneIn) -> DeliveryZone:
        zone = await self.get_zone(zone_id)
        for k, v in data.model_dump().items():
            setattr(zone, k, v)
        await self.session.flush()
        await self.session.refresh(zone)
        return zone

    async def delete_zone(self, zone_id: UUID) -> None:
        zone = await self.get_zone(zone_id)
        zone.soft_delete()
        await self.session.flush()
