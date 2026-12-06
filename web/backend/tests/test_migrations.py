from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect

from app.core.config import settings


def test_migration_upgrade_and_downgrade(tmp_path, monkeypatch):
    url = "sqlite:///" + str(tmp_path / "migration-test.db").replace("\\", "/")
    monkeypatch.setattr(settings, "DATABASE_URL", url)
    config = Config("alembic.ini")
    command.upgrade(config, "head")
    engine = create_engine(url)
    assert {"users", "devices", "device_positions", "device_events", "device_safety_zones"} <= set(inspect(engine).get_table_names())
    command.downgrade(config, "2715f884d5a9")
    assert "device_positions" not in inspect(engine).get_table_names()
    assert "devices" in inspect(engine).get_table_names()
    engine.dispose()
