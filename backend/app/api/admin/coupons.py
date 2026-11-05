"""Cupons de desconto — só o dono cria, edita e apaga (mexe direto no faturamento)."""

from uuid import UUID

from fastapi import APIRouter

from app.api.deps import DBSession, OwnerUser
from app.schemas.coupon import CouponIn, CouponOut, CouponUpdate
from app.services.coupon_service import CouponService

router = APIRouter(prefix="/coupons", tags=["painel: cupons"])


@router.get("", response_model=list[CouponOut])
async def list_coupons(_: OwnerUser, session: DBSession):
    return await CouponService(session).list_all()


@router.post("", response_model=CouponOut, status_code=201)
async def create_coupon(body: CouponIn, _: OwnerUser, session: DBSession):
    return await CouponService(session).create(body)


@router.put("/{coupon_id}", response_model=CouponOut)
async def update_coupon(coupon_id: UUID, body: CouponUpdate, _: OwnerUser, session: DBSession):
    return await CouponService(session).update(coupon_id, body)


@router.delete("/{coupon_id}", status_code=204)
async def delete_coupon(coupon_id: UUID, _: OwnerUser, session: DBSession) -> None:
    await CouponService(session).delete(coupon_id)
