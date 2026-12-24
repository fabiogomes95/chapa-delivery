"""Cupons de desconto: cadastro no painel e leitura."""
import re
from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.coupon import CouponKind

_CODE = re.compile(r"^[A-Z0-9_-]{3,30}$")


def normalize_code(raw: str) -> str:
    """Cliente digita no celular: tira espaços e ignora maiúsculas/minúsculas."""
    return re.sub(r"\s+", "", raw or "").upper()


class CouponIn(BaseModel):
    code: str
    kind: CouponKind
    value: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    min_order_value: Decimal = Field(default=Decimal("0"), ge=0, max_digits=10, decimal_places=2)
    max_uses: int | None = Field(default=None, ge=1, le=1_000_000)
    max_uses_per_customer: int | None = Field(default=None, ge=1, le=1_000_000)
    valid_from: date | None = None
    valid_until: date | None = None
    is_active: bool = True

    @field_validator("code")
    @classmethod
    def _code(cls, v: str) -> str:
        v = normalize_code(v)
        if not _CODE.match(v):
            # código vai ser digitado por cliente: sem acento nem símbolo que o teclado esconde
            raise ValueError("Use de 3 a 30 letras sem acento, números, - ou _")
        return v

    @model_validator(mode="after")
    def _consistency(self) -> "CouponIn":
        if self.kind == CouponKind.PERCENT and self.value > 100:
            raise ValueError("Percentual vai de 0,01 a 100")
        if self.valid_from and self.valid_until and self.valid_until < self.valid_from:
            raise ValueError("A data final precisa ser igual ou depois da inicial")
        return self


class CouponUpdate(CouponIn):
    version: int


class CouponOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    version: int
    code: str
    kind: CouponKind
    value: Decimal
    min_order_value: Decimal
    max_uses: int | None
    max_uses_per_customer: int | None
    valid_from: date | None
    valid_until: date | None
    is_active: bool
    created_at: datetime
    uses: int = 0  # pedidos não cancelados com este cupom
