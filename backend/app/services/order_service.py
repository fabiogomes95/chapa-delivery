"""Carrinho → cotação → pedido, e operação dos pedidos pelo painel.

PRINCÍPIO: o navegador do cliente NUNCA define preço. Ele manda ids e
quantidades; aqui o preço de cada item e de cada opção é relido do banco,
o total é recalculado e gravado como snapshot no pedido.
"""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import Select, func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlalchemy.orm.exc import StaleDataError

from app.core import events
from app.core.config import settings
from app.core.exceptions import BusinessRuleError, NotFoundError, OptimisticLockError
from app.core.security import new_tracking_token
from app.models.customer import Customer
from app.models.menu import MenuCategory, MenuItem
from app.models.order import (
    FulfillmentType,
    Order,
    OrderItem,
    OrderStatus,
    OrderStatusHistory,
    PaymentMethod,
    PaymentStatus,
)
from app.models.payment import PixChargeStatus
from app.schemas.order import (
    CartItemIn,
    CartLine,
    CartQuoteOut,
    CheckoutIn,
    OrderItemOut,
    OrderOut,
    PixOut,
    PublicOrderOut,
    TimelineEntry,
)
from app.services.coupon_service import CouponService
from app.services.order_state import ACTIVE, apply_transition
from app.services.payment_service import PaymentService
from app.services.store_service import StoreService, accepted_payment_methods, is_open_now

CENT = Decimal("0.01")


@dataclass
class _Priced:
    item: MenuItem
    cart: CartItemIn
    unit_price: Decimal
    options: list[dict]
    line_total: Decimal


def _with_relations(stmt: Select) -> Select:
    return stmt.options(
        selectinload(Order.items), selectinload(Order.history), selectinload(Order.pix_charges)
    )


class OrderService:
    def __init__(self, session: AsyncSession, payments: PaymentService | None = None) -> None:
        self.session = session
        self.store = StoreService(session)
        self.payments = payments or PaymentService(session)
        self.coupons = CouponService(session)

    # ── Preço ─────────────────────────────────────────────────────────────────

    async def _price_items(self, cart: list[CartItemIn]) -> list[_Priced]:
        ids = {c.menu_item_id for c in cart}
        stmt = (
            select(MenuItem)
            .join(MenuCategory, MenuItem.category_id == MenuCategory.id)
            .where(
                MenuItem.id.in_(ids),
                MenuItem.deleted_at.is_(None),
                MenuItem.is_active.is_(True),
                MenuCategory.deleted_at.is_(None),
                MenuCategory.is_active.is_(True),
            )
        )
        found = {i.id: i for i in (await self.session.execute(stmt)).scalars()}

        priced: list[_Priced] = []
        for c in cart:
            mi = found.get(c.menu_item_id)
            if mi is None:
                raise BusinessRuleError("Um item do carrinho saiu do cardápio. Atualize a página.")
            if not mi.is_available:
                raise BusinessRuleError(f"'{mi.name}' esgotou. Remova do carrinho para continuar.")

            index: dict[str, tuple[dict, dict]] = {}
            for g in mi.option_groups or []:
                for o in g["options"]:
                    index[o["id"]] = (g, o)

            chosen_ids = list(dict.fromkeys(c.option_ids))  # remove repetidos, mantém ordem
            per_group: dict[str, int] = {}
            chosen: list[dict] = []
            extra = Decimal("0")
            for oid in chosen_ids:
                if oid not in index:
                    raise BusinessRuleError(f"'{mi.name}': uma opção escolhida não existe mais. Monte o item de novo.")
                g, o = index[oid]
                per_group[g["id"]] = per_group.get(g["id"], 0) + 1
                price = Decimal(str(o.get("price", "0")))
                extra += price
                chosen.append({"group": g["name"], "name": o["name"], "price": str(price.quantize(CENT))})

            for g in mi.option_groups or []:
                n = per_group.get(g["id"], 0)
                if n < g.get("min", 0):
                    raise BusinessRuleError(f"'{mi.name}': escolha ao menos {g['min']} em '{g['name']}'.")
                if n > g.get("max", 1):
                    raise BusinessRuleError(f"'{mi.name}': no máximo {g['max']} em '{g['name']}'.")

            unit = (mi.price + extra).quantize(CENT)
            priced.append(
                _Priced(item=mi, cart=c, unit_price=unit, options=chosen, line_total=(unit * c.quantity).quantize(CENT))
            )
        return priced

    async def quote(
        self,
        items: list[CartItemIn],
        fulfillment: FulfillmentType,
        zone_id: UUID | None,
        coupon_code: str | None = None,
    ) -> tuple[CartQuoteOut, list[_Priced], str | None]:
        store = await self.store.get()
        priced = await self._price_items(items)
        subtotal = sum((p.line_total for p in priced), Decimal("0")).quantize(CENT)

        fee = Decimal("0")
        extra_minutes = 0
        zone_name: str | None = None
        if fulfillment == FulfillmentType.DELIVERY and zone_id is not None:
            zone = await self.store.get_zone(zone_id)
            if not zone.is_active:
                raise BusinessRuleError(f"No momento não entregamos em {zone.name}.")
            fee, extra_minutes, zone_name = zone.fee, zone.extra_minutes, zone.name

        # Cupom na cotação é só prévia: se não vale, a sacola mostra o motivo e
        # segue sem desconto. Quem trava e valida de verdade é o create().
        discount = Decimal("0")
        applied_code: str | None = None
        coupon_error: str | None = None
        if coupon_code and coupon_code.strip():
            try:
                coupon, discount = await self.coupons.preview(coupon_code, subtotal)
                applied_code = coupon.code
            except BusinessRuleError as exc:
                coupon_error = exc.message

        out = CartQuoteOut(
            lines=[
                CartLine(
                    menu_item_id=p.item.id,
                    name=p.item.name,
                    quantity=p.cart.quantity,
                    unit_price=p.unit_price,
                    options=p.options,
                    notes=p.cart.notes,
                    line_total=p.line_total,
                )
                for p in priced
            ],
            subtotal=subtotal,
            delivery_fee=fee,
            discount=discount,
            total=(subtotal - discount + fee).quantize(CENT),
            coupon_code=applied_code,
            coupon_error=coupon_error,
            estimated_minutes=store.prep_time_minutes + extra_minutes,
            min_order_value=store.min_order_value,
            below_minimum=subtotal < store.min_order_value,
        )
        return out, priced, zone_name

    # ── Checkout ──────────────────────────────────────────────────────────────

    async def _upsert_customer(self, data: CheckoutIn) -> Customer:
        # Insere sem falhar se já existir: dois primeiros pedidos do mesmo telefone ao
        # mesmo tempo não podem derrubar um deles.
        await self.session.execute(
            pg_insert(Customer)
            .values(phone=data.customer_phone, name=data.customer_name, orders_count=0)
            .on_conflict_do_nothing(index_elements=[Customer.phone])
        )
        stmt = select(Customer).where(Customer.phone == data.customer_phone).with_for_update()
        customer = (await self.session.execute(stmt)).scalar_one()
        customer.name = data.customer_name
        if data.customer_email:
            customer.email = data.customer_email
        if data.address:
            customer.last_address = data.address.model_dump(mode="json")
        customer.orders_count = (customer.orders_count or 0) + 1
        await self.session.flush()
        return customer

    async def create(self, data: CheckoutIn) -> Order:
        store = await self.store.get()
        if not is_open_now(store):
            raise BusinessRuleError(store.closed_message or "A loja está fechada agora.")
        if data.fulfillment == FulfillmentType.DELIVERY and not store.accepts_delivery:
            raise BusinessRuleError("No momento não estamos fazendo entregas — só retirada.")
        if data.fulfillment == FulfillmentType.PICKUP and not store.accepts_pickup:
            raise BusinessRuleError("No momento não estamos aceitando retirada no local.")
        if data.payment_method not in accepted_payment_methods(store):
            raise BusinessRuleError("Forma de pagamento não aceita.")

        zone_id = data.address.zone_id if (data.address and data.fulfillment == FulfillmentType.DELIVERY) else None
        quote, priced, zone_name = await self.quote(data.items, data.fulfillment, zone_id)
        if quote.below_minimum:
            raise BusinessRuleError(f"Pedido mínimo de R$ {store.min_order_value:.2f}".replace(".", ","))

        # Cupom no pedido é estrito: inválido = erro. O cliente não pode achar
        # que ganhou desconto e acabar pagando o preço cheio.
        coupon = None
        discount = Decimal("0")
        if data.coupon_code and data.coupon_code.strip():
            coupon, discount = await self.coupons.apply(data.coupon_code, quote.subtotal, data.customer_phone)
        total = (quote.subtotal - discount + quote.delivery_fee).quantize(CENT)

        if data.payment_method == PaymentMethod.PIX_ONLINE and total <= 0:
            raise BusinessRuleError("Com esse cupom o pedido fica de graça. Escolha outra forma de pagamento.")
        if data.change_for is not None and data.change_for < total:
            raise BusinessRuleError("O valor para troco precisa ser maior que o total do pedido.")

        customer = await self._upsert_customer(data)
        is_pix_online = data.payment_method == PaymentMethod.PIX_ONLINE
        addr = data.address if data.fulfillment == FulfillmentType.DELIVERY else None

        order = Order(
            tracking_token=new_tracking_token(),
            status=OrderStatus.AWAITING_PAYMENT if is_pix_online else OrderStatus.RECEIVED,
            fulfillment=data.fulfillment,
            customer_id=customer.id,
            customer_name=data.customer_name,
            customer_phone=data.customer_phone,
            zone_id=zone_id,
            zone_name=zone_name,
            address_street=addr.street if addr else None,
            address_number=addr.number if addr else None,
            address_complement=addr.complement if addr else None,
            address_reference=addr.reference if addr else None,
            notes=data.notes,
            subtotal=quote.subtotal,
            delivery_fee=quote.delivery_fee,
            discount=discount,
            coupon_id=coupon.id if coupon else None,
            coupon_code=coupon.code if coupon else None,
            total=total,
            payment_method=data.payment_method,
            payment_status=PaymentStatus.PENDING,
            change_for=data.change_for,
            estimated_minutes=quote.estimated_minutes,
            received_at=None if is_pix_online else datetime.now(UTC),
            items=[
                OrderItem(
                    menu_item_id=p.item.id,
                    position=i,
                    name=p.item.name,
                    quantity=p.cart.quantity,
                    unit_price=p.unit_price,
                    options=p.options,
                    notes=p.cart.notes,
                    line_total=p.line_total,
                )
                for i, p in enumerate(priced)
            ],
            history=[],
            pix_charges=[],
        )
        self.session.add(order)
        await self.session.flush()
        await self.session.refresh(order, ["code"])

        order.history.append(OrderStatusHistory(from_status=None, to_status=order.status.value))

        if is_pix_online:
            # Se o gateway falhar, a exceção desfaz a transação inteira (pedido some):
            # melhor o cliente escolher outra forma de pagamento do que um pedido órfão.
            await self.payments.create_charge(
                order, payer_email=str(data.customer_email), payer_name=data.customer_name
            )
            await events.publish(self.session, "order.awaiting_payment", order_id=str(order.id), code=order.code)
        else:
            await events.publish(self.session, "order.created", order_id=str(order.id), code=order.code)

        await self.session.flush()
        return order

    # ── Leitura ───────────────────────────────────────────────────────────────

    async def get(self, order_id: UUID) -> Order:
        order = (await self.session.execute(_with_relations(select(Order).where(Order.id == order_id)))).scalar_one_or_none()
        if order is None:
            raise NotFoundError("Pedido", order_id)
        return order

    async def get_by_token(self, token: str) -> Order:
        stmt = _with_relations(select(Order).where(Order.tracking_token == token))
        order = (await self.session.execute(stmt)).scalar_one_or_none()
        if order is None:
            raise NotFoundError("Pedido")
        return order

    async def list_board(self) -> list[Order]:
        """Painel: tudo que está em andamento + o que fechou hoje."""
        tz = ZoneInfo(settings.TIMEZONE)
        today_start = datetime.combine(datetime.now(tz).date(), time.min, tzinfo=tz)
        stmt = _with_relations(
            select(Order)
            .where(or_(Order.status.in_(ACTIVE), Order.created_at >= today_start))
            .order_by(Order.created_at.desc())
            .limit(300)
        )
        return list((await self.session.execute(stmt)).scalars())

    async def list_history(
        self, *, date_from: datetime, date_to: datetime, search: str | None, limit: int, offset: int
    ) -> tuple[list[Order], int]:
        filters = [Order.created_at >= date_from, Order.created_at < date_to]
        if search:
            s = search.strip()
            conds = [Order.customer_name.ilike(f"%{s}%"), Order.customer_phone.contains("".join(filter(str.isdigit, s)) or s)]
            code = s.lstrip("#")
            if code.isdecimal() and len(code) <= 9:  # telefone não cabe no inteiro do número do pedido
                conds.append(Order.code == int(s.lstrip("#")))
            filters.append(or_(*conds))
        total = (await self.session.execute(select(func.count()).select_from(Order).where(*filters))).scalar_one()
        stmt = _with_relations(
            select(Order).where(*filters).order_by(Order.created_at.desc()).limit(limit).offset(offset)
        )
        return list((await self.session.execute(stmt)).scalars()), total

    # ── Operação (painel) ─────────────────────────────────────────────────────

    def _check_version(self, order: Order, version: int) -> None:
        if order.version != version:
            raise OptimisticLockError()

    async def _flush(self) -> None:
        try:
            await self.session.flush()
        except StaleDataError as exc:
            raise OptimisticLockError() from exc

    async def change_status(
        self, order_id: UUID, to: OrderStatus, version: int, user_id: UUID, note: str | None = None
    ) -> Order:
        order = await self.get(order_id)
        self._check_version(order, version)
        if to == OrderStatus.CANCELLED:
            raise BusinessRuleError("Use a ação de cancelar (exige motivo).")
        apply_transition(order, to, user_id=user_id, note=note)
        await self._flush()
        await events.publish(self.session, "order.updated", order_id=str(order.id), code=order.code)
        return await self.get(order_id)

    async def cancel(self, order_id: UUID, version: int, reason: str, user_id: UUID) -> Order:
        order = await self.get(order_id)
        self._check_version(order, version)
        order.cancel_reason = reason
        apply_transition(order, OrderStatus.CANCELLED, user_id=user_id, note=reason)
        for c in order.pix_charges:
            if c.status == PixChargeStatus.PENDING:
                c.status = PixChargeStatus.CANCELLED
        await self._flush()
        await events.publish(self.session, "order.updated", order_id=str(order.id), code=order.code)
        return await self.get(order_id)

    async def mark_paid(self, order_id: UUID, version: int) -> Order:
        order = await self.get(order_id)
        self._check_version(order, version)
        if order.payment_method == PaymentMethod.PIX_ONLINE:
            raise BusinessRuleError("Pix online é confirmado automaticamente pelo banco.")
        if order.status == OrderStatus.CANCELLED:
            raise BusinessRuleError("Este pedido foi cancelado.")
        order.payment_status = PaymentStatus.PAID
        await self._flush()
        await events.publish(self.session, "order.updated", order_id=str(order.id), code=order.code)
        return await self.get(order_id)

    # ── Serialização ──────────────────────────────────────────────────────────

    async def to_admin(self, order: Order) -> OrderOut:
        out = OrderOut.model_validate(order)
        if order.customer_id:
            customer = await self.session.get(Customer, order.customer_id)
            out.customer_orders_count = customer.orders_count if customer else None
        return out

    async def to_public(self, order: Order) -> PublicOrderOut:
        store = await self.store.get()
        pix: PixOut | None = None
        if order.payment_method == PaymentMethod.PIX_ONLINE and order.pix_charges:
            c = max(order.pix_charges, key=lambda c: c.created_at)
            pix = PixOut(
                qr_code=c.qr_code,
                qr_code_base64=c.qr_code_base64,
                expires_at=c.expires_at,
                amount=c.amount,
                status=c.status.value,
            )
        address_line = None
        if order.fulfillment == FulfillmentType.DELIVERY:
            address_line = f"{order.address_street}, {order.address_number}" + (
                f" — {order.address_complement}" if order.address_complement else ""
            )
        return PublicOrderOut(
            code=order.code,
            tracking_token=order.tracking_token,
            status=order.status,
            fulfillment=order.fulfillment,
            customer_name=order.customer_name.split()[0],
            zone_name=order.zone_name,
            address_line=address_line,
            items=[OrderItemOut.model_validate(i) for i in order.items],
            subtotal=order.subtotal,
            delivery_fee=order.delivery_fee,
            discount=order.discount,
            coupon_code=order.coupon_code,
            total=order.total,
            payment_method=order.payment_method,
            payment_status=order.payment_status,
            change_for=order.change_for,
            estimated_minutes=order.estimated_minutes,
            created_at=order.created_at,
            cancel_reason=order.cancel_reason,
            timeline=[TimelineEntry(status=h.to_status, at=h.created_at) for h in order.history],
            pix=pix,
            store_whatsapp=store.whatsapp,
        )


def day_range(date_from: str | None, date_to: str | None) -> tuple[datetime, datetime]:
    """Converte 'YYYY-MM-DD' (dias da loja) em intervalo [início, fim) com fuso."""
    tz = ZoneInfo(settings.TIMEZONE)
    today = datetime.now(tz).date()
    try:
        d0 = date.fromisoformat(date_from) if date_from else today
        d1 = date.fromisoformat(date_to) if date_to else d0
        # o dia seguinte ao fim precisa existir no calendário
        d0 + timedelta(days=1), d1 + timedelta(days=1)
    except (ValueError, OverflowError):
        raise BusinessRuleError("Data inválida.") from None
    if d1 < d0:
        d0, d1 = d1, d0
    return (
        datetime.combine(d0, time.min, tzinfo=tz),
        datetime.combine(d1 + timedelta(days=1), time.min, tzinfo=tz),
    )
