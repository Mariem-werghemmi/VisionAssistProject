"""Positions envoyées par le téléphone du porteur.

Revision ID: c41e7a2b9f10
Revises: 9ab124c56def
Create Date: 2026-12-05
"""
from alembic import op
import sqlalchemy as sa

revision = "c41e7a2b9f10"
down_revision = "9ab124c56def"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("devices", sa.Column("phone_token_version", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("devices", sa.Column("phone_token_issued_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("device_positions", sa.Column("source", sa.String(length=20), nullable=False, server_default="glasses"))


def downgrade() -> None:
    op.drop_column("device_positions", "source")
    op.drop_column("devices", "phone_token_issued_at")
    op.drop_column("devices", "phone_token_version")
