"""Add GPS history, device events and safety zones.

Revision ID: 9ab124c56def
Revises: 2715f884d5a9
"""
from alembic import op
import sqlalchemy as sa

revision = "9ab124c56def"
down_revision = "2715f884d5a9"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "device_positions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("device_id", sa.Integer(), sa.ForeignKey("devices.id"), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("accuracy_m", sa.Float(), nullable=True),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_positions_device_recorded", "device_positions", ["device_id", "recorded_at"])
    op.create_table(
        "device_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("device_id", sa.Integer(), sa.ForeignKey("devices.id"), nullable=False),
        sa.Column("kind", sa.String(40), nullable=False),
        sa.Column("severity", sa.String(20), nullable=False),
        sa.Column("message", sa.String(300), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_events_device_created", "device_events", ["device_id", "created_at"])
    op.create_table(
        "device_safety_zones",
        sa.Column("device_id", sa.Integer(), sa.ForeignKey("devices.id"), primary_key=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("radius_m", sa.Integer(), nullable=False),
    )


def downgrade():
    op.drop_table("device_safety_zones")
    op.drop_table("device_events")
    op.drop_table("device_positions")
