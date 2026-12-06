
import enum
from datetime import datetime, timezone

from sqlalchemy import (
    DateTime,
    JSON,
    Enum,
    Float,
    ForeignKey,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class DeviceStatus(str, enum.Enum):
    CONNECTED = "connected"
    OFFLINE = "offline"
    ERROR = "error"


class Device(Base):
    __tablename__ = "devices"

    # Données créées par l'admin quand la lunette est mise en stock
    id: Mapped[int] = mapped_column(primary_key=True)

    serial_number: Mapped[str] = mapped_column(
        String(50),
        unique=True,
        index=True
    )

    pairing_code: Mapped[str] = mapped_column(
        String(20),
        unique=True,
        index=True
    )

    api_key_hash: Mapped[str] = mapped_column(String(255))

    is_active: Mapped[bool] = mapped_column(default=True)

    # Données renseignées quand le proche réclame la lunette
    name: Mapped[str] = mapped_column(String(100), default="")

    # Le porteur n'a pas de compte : simple profil rattaché au dispositif
    wearer_name: Mapped[str] = mapped_column(String(100), default="")

    # None = lunette en stock, pas encore réclamée
    owner_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"),
        default=None
    )

    claimed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        default=None
    )

    status: Mapped[DeviceStatus] = mapped_column(
        Enum(DeviceStatus),
        default=DeviceStatus.OFFLINE
    )

    battery_level: Mapped[int | None] = mapped_column(default=None)

    last_seen: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        default=None
    )

    # Dernière détection transmise par la lunette (Raspberry Pi) :
    # libellés des objets vus, distance du capteur ultrason, heure de réception.
    last_objects: Mapped[list[str] | None] = mapped_column(JSON, default=None)
    last_distance_cm: Mapped[float | None] = mapped_column(Float, default=None)
    last_detection_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        default=None
    )

    # Caméra ESP32-CAM de la lunette, vérifiée par la Raspberry Pi à chaque envoi :
    # {"en_ligne": bool, "ip": ..., "rssi_dbm": ..., "uptime_s": ...}
    esp32_state: Mapped[dict | None] = mapped_column(JSON, default=None)
    esp32_checked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        default=None
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc)
    )

    # Jeton du téléphone du porteur (envoi des positions GPS).
    # Incrémenter la version invalide tous les jetons émis auparavant.
    phone_token_version: Mapped[int] = mapped_column(default=0, server_default="0")
    phone_token_issued_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        default=None
    )

    owner = relationship("User")


class DeviceContact(Base):
    """Lien entre un dispositif et un proche qui le suit."""

    __tablename__ = "device_contacts"

    __table_args__ = (
        UniqueConstraint("device_id", "user_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    device_id: Mapped[int] = mapped_column(
        ForeignKey("devices.id")
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id")
    )

    notification_level: Mapped[str] = mapped_column(
        String(20),
        default="all"
    )
