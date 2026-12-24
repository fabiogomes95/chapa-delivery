"""Reúne os models, para o SQLAlchemy e o Alembic conhecerem todas as tabelas."""
from app.models.coupon import Coupon, CouponKind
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
from app.models.payment import PixCharge, PixChargeStatus
from app.models.store import DeliveryZone, StoreSettings
from app.models.user import User, UserRole

__all__ = [
    "Coupon",
    "CouponKind",
    "Customer",
    "DeliveryZone",
    "FulfillmentType",
    "MenuCategory",
    "MenuItem",
    "Order",
    "OrderItem",
    "OrderStatus",
    "OrderStatusHistory",
    "PaymentMethod",
    "PaymentStatus",
    "PixCharge",
    "PixChargeStatus",
    "StoreSettings",
    "User",
    "UserRole",
]
