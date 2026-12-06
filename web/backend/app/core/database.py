
from sqlalchemy import create_engine, make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings


engine_options = {"pool_pre_ping": True}
if make_url(settings.DATABASE_URL).get_backend_name() == "postgresql":
    engine_options.update(connect_args={"connect_timeout": 3}, pool_timeout=5)

engine = create_engine(settings.DATABASE_URL, **engine_options)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False
)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
