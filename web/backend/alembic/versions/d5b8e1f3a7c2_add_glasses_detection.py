"""Dernière détection transmise par la lunette (objets, distance).

Revision ID: d5b8e1f3a7c2
Revises: c41e7a2b9f10
Create Date: 2026-12-05
"""
from alembic import op
import sqlalchemy as sa

revision = "d5b8e1f3a7c2"
down_revision = "c41e7a2b9f10"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("devices", sa.Column("last_objects", sa.JSON(), nullable=True))
    op.add_column("devices", sa.Column("last_distance_cm", sa.Float(), nullable=True))
    op.add_column("devices", sa.Column("last_detection_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("devices", "last_detection_at")
    op.drop_column("devices", "last_distance_cm")
    op.drop_column("devices", "last_objects")
