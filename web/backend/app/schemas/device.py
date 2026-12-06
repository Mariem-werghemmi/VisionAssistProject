from datetime import datetime
from typing import Annotated

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.models.device import DeviceStatus


class DeviceProfile(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=100)
    wearer_name: str = Field(min_length=2, max_length=100)


class DeviceClaim(DeviceProfile):
    pairing_code: str = Field(min_length=4, max_length=20)


class DeviceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    serial_number: str
    name: str
    wearer_name: str
    is_active: bool
    status: DeviceStatus
    battery_level: int | None
    last_seen: datetime | None
    claimed_at: datetime | None
    phone_token_issued_at: datetime | None = None
    last_objects: list[str] | None = None
    last_distance_cm: float | None = None
    last_detection_at: datetime | None = None
    esp32_state: dict | None = None
    esp32_checked_at: datetime | None = None


class PositionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    latitude: float
    longitude: float
    accuracy_m: float | None
    recorded_at: datetime
    source: str = "glasses"


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: str
    severity: str
    message: str
    created_at: datetime


class SafetyZoneIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=100)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    radius_m: int = Field(ge=100, le=50000)


class SafetyZoneOut(SafetyZoneIn):
    model_config = ConfigDict(from_attributes=True)


class Esp32State(BaseModel):
    """État de la caméra ESP32-CAM, tel que la Raspberry Pi l'a lu sur /etat."""
    model_config = ConfigDict(extra="forbid")

    en_ligne: bool
    ip: str | None = Field(default=None, max_length=45)
    rssi_dbm: int | None = Field(default=None, ge=-127, le=0)
    uptime_s: int | None = Field(default=None, ge=0)


class DeviceTelemetry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # "batterie" est accepté comme synonyme (format envoyé par la Raspberry Pi).
    battery_level: int | None = Field(default=None, ge=0, le=100,
                                      validation_alias=AliasChoices("battery_level", "batterie"))
    # Dernière détection : libellés des objets vus (liste vide = rien devant), distance ultrason.
    objets: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]] | None = Field(
        default=None, max_length=30)
    distance_cm: float | None = Field(default=None, ge=0, le=1000)
    esp32: Esp32State | None = None
    status: DeviceStatus = DeviceStatus.CONNECTED
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    accuracy_m: float | None = Field(default=None, gt=0, le=100000)

    @model_validator(mode="after")
    def coordinates_together(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Latitude et longitude doivent être transmises ensemble")
        if self.accuracy_m is not None and self.latitude is None:
            raise ValueError("La précision nécessite une position GPS")
        return self


class PhonePositionIn(BaseModel):
    """Position envoyée par le téléphone du porteur (POST /positions)."""
    model_config = ConfigDict(extra="forbid")
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy_m: float | None = Field(default=None, gt=0, le=100000)
    # Heure de la mesure sur le téléphone ; à défaut, heure de réception.
    timestamp: datetime | None = None
    # Niveau de batterie du téléphone du porteur (%), affiché comme batterie de la lunette.
    battery_level: int | None = Field(default=None, ge=0, le=100)


class PhoneTokenOut(BaseModel):
    token: str
    issued_at: datetime
    endpoint: str = "/positions"
