"""
app/services/report_service.py

Resumo de vendas por período. Conta só pedidos concluídos como faturamento;
cancelados aparecem à parte (quantidade e valor perdido).
"""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.order import Order, OrderItem, OrderStatus


class Bucket(BaseModel):
    key: str
    orders: int
    total: Decimal


class TopItem(BaseModel):
    name: str
    quantity: int
    total: Decimal


class SummaryOut(BaseModel):
    date_from: datetime
    date_to: datetime
    completed_orders: int
    revenue: Decimal
    delivery_fees: Decimal
    discounts: Decimal  # dado em cupons; revenue já vem com ele descontado
    average_ticket: Decimal
    cancelled_orders: int
    cancelled_value: Decimal
    by_payment: list[Bucket]
    by_fulfillment: list[Bucket]
    by_day: list[Bucket]
    top_items: list[TopItem]
    avg_minutes_to_complete: int | None


class ReportService:
    def __init__(self, session: AsyncSession, tz: str) -> None:
        self.session = session
        self.tz = tz

    async def summary(self, date_from: datetime, date_to: datetime) -> SummaryOut:
        period = [Order.created_at >= date_from, Order.created_at < date_to]
        done = [*period, Order.status == OrderStatus.COMPLETED]

        row = (
            await self.session.execute(
                select(
                    func.count(),
                    func.coalesce(func.sum(Order.total), 0),
                    func.coalesce(func.sum(Order.delivery_fee), 0),
                    func.coalesce(func.sum(Order.discount), 0),
                    func.avg(func.extract("epoch", Order.completed_at - Order.created_at)),
                ).where(*done)
            )
        ).one()
        n, revenue, fees, discounts, avg_secs = int(row[0]), Decimal(row[1]), Decimal(row[2]), Decimal(row[3]), row[4]

        crow = (
            await self.session.execute(
                select(func.count(), func.coalesce(func.sum(Order.total), 0)).where(
                    *period, Order.status == OrderStatus.CANCELLED
                )
            )
        ).one()

        async def buckets(col) -> list[Bucket]:  # noqa: ANN001
            rows = await self.session.execute(
                select(col, func.count(), func.sum(Order.total)).where(*done).group_by(col).order_by(func.sum(Order.total).desc())
            )
            return [Bucket(key=str(getattr(k, "value", k)), orders=c, total=Decimal(t)) for k, c, t in rows]

        local_day = func.to_char(func.timezone(self.tz, Order.created_at), "YYYY-MM-DD")
        by_day_rows = await self.session.execute(
            select(local_day, func.count(), func.sum(Order.total)).where(*done).group_by(local_day).order_by(local_day)
        )

        top_rows = await self.session.execute(
            select(OrderItem.name, func.sum(OrderItem.quantity), func.sum(OrderItem.line_total))
            .join(Order, OrderItem.order_id == Order.id)
            .where(*done)
            .group_by(OrderItem.name)
            .order_by(func.sum(OrderItem.quantity).desc())
            .limit(10)
        )

        return SummaryOut(
            date_from=date_from,
            date_to=date_to,
            completed_orders=n,
            revenue=revenue,
            delivery_fees=fees,
            discounts=discounts,
            average_ticket=(revenue / n).quantize(Decimal("0.01")) if n else Decimal("0"),
            cancelled_orders=int(crow[0]),
            cancelled_value=Decimal(crow[1]),
            by_payment=await buckets(Order.payment_method),
            by_fulfillment=await buckets(Order.fulfillment),
            by_day=[Bucket(key=d, orders=c, total=Decimal(t)) for d, c, t in by_day_rows],
            top_items=[TopItem(name=nm, quantity=int(q), total=Decimal(t)) for nm, q, t in top_rows],
            avg_minutes_to_complete=round(float(avg_secs) / 60) if avg_secs is not None else None,
        )
