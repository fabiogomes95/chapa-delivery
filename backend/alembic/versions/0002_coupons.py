"""cupons de desconto

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-05

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0002'
down_revision: Union[str, Sequence[str], None] = '0001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# FK com nome explícito: sem nome, o downgrade não tem como achar a constraint
_FK = 'fk_orders_coupon_id_coupons'


def upgrade() -> None:
    op.create_table('coupons',
    sa.Column('code', sa.String(length=30), nullable=False),
    sa.Column('kind', sa.Enum('percent', 'fixed', name='coupon_kind_enum'), nullable=False),
    sa.Column('value', sa.Numeric(precision=12, scale=2), nullable=False),
    sa.Column('min_order_value', sa.Numeric(precision=12, scale=2), nullable=False),
    sa.Column('max_uses', sa.Integer(), nullable=True),
    sa.Column('max_uses_per_customer', sa.Integer(), nullable=True),
    sa.Column('valid_from', sa.Date(), nullable=True),
    sa.Column('valid_until', sa.Date(), nullable=True),
    sa.Column('is_active', sa.Boolean(), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('version', sa.Integer(), server_default=sa.text('1'), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_coupons_deleted_at'), 'coupons', ['deleted_at'], unique=False)
    op.create_index('uq_coupons_code_alive', 'coupons', ['code'], unique=True,
                    postgresql_where=sa.text('deleted_at IS NULL'))

    op.add_column('orders', sa.Column('coupon_id', sa.UUID(), nullable=True))
    op.add_column('orders', sa.Column('coupon_code', sa.String(length=30), nullable=True))
    op.create_index(op.f('ix_orders_coupon_id'), 'orders', ['coupon_id'], unique=False)
    op.create_foreign_key(_FK, 'orders', 'coupons', ['coupon_id'], ['id'], ondelete='SET NULL')


def downgrade() -> None:
    op.drop_constraint(_FK, 'orders', type_='foreignkey')
    op.drop_index(op.f('ix_orders_coupon_id'), table_name='orders')
    op.drop_column('orders', 'coupon_code')
    op.drop_column('orders', 'coupon_id')
    op.drop_index('uq_coupons_code_alive', table_name='coupons')
    op.drop_index(op.f('ix_coupons_deleted_at'), table_name='coupons')
    op.drop_table('coupons')
    op.execute("DROP TYPE IF EXISTS coupon_kind_enum")
