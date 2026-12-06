"""État de la caméra ESP32-CAM transmis par la Raspberry Pi.

Revision ID: e7c4a9d2b6f1
Revises: d5b8e1f3a7c2
Create Date: 2026-12-05
"""
from alembic import op
import sqlalchemy as sa

revision = "e7c4a9d2b6f1"
down_revision = "d5b8e1f3a7c2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("devices", sa.Column("esp32_state", sa.JSON(), nullable=True))
    op.add_column("devices", sa.Column("esp32_checked_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("devices", "esp32_checked_at")
    op.drop_column("devices", "esp32_state")
