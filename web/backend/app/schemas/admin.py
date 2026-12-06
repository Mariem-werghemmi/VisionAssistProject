from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.device import DeviceStatus
from app.models.user import UserRole


class DailyActivity(BaseModel):
    day: str
    info: int
    warning: int


class AdminOverview(BaseModel):
    users_total: int
    caregivers: int
    admins: int
    devices_total: int
    devices_in_stock: int
    devices_claimed: int
    devices_inactive: int
    devices_online: int
    devices_never_seen: int
    devices_low_battery: int
    positions_24h: int
    events_24h: int
    warnings_24h: int
    activity_7d: list[DailyActivity]


class OwnerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    full_name: str
    email: str


class AdminDeviceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    serial_number: str
    # Le code n'est renvoyé que tant que les lunettes sont en stock (voir le routeur).
    pairing_code: str | None
    name: str
    wearer_name: str
    is_active: bool
    status: DeviceStatus
    battery_level: int | None
    last_seen: datetime | None
    claimed_at: datetime | None
    created_at: datetime
    owner: OwnerOut | None


class AdminDeviceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    serial_number: str = Field(min_length=2, max_length=50)
    # Vide : une clé matérielle est générée côté serveur.
    api_key: str | None = Field(default=None, min_length=8, max_length=72)


class AdminDeviceCreated(BaseModel):
    device: AdminDeviceOut
    pairing_code: str
    # Affichée une seule fois : seul son hash est conservé.
    api_key: str


class AdminDeviceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_active: bool


class AdminUserOut(BaseModel):
    id: int
    full_name: str
    email: str
    role: UserRole
    created_at: datetime
    device_count: int


class AdminEventOut(BaseModel):
    id: int
    kind: str
    severity: str
    message: str
    created_at: datetime
    device_id: int
    serial_number: str
    wearer_name: str
