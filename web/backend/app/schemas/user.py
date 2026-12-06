from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.user import UserRole
from pydantic import field_validator


class UserCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    full_name: str = Field(min_length=2, max_length=100)
    password: str = Field(min_length=8, max_length=72)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str
    role: UserRole


class UserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    # Passwords must preserve whitespace exactly as entered.
    current_password: str | None = Field(default=None, max_length=72)

    @field_validator("full_name", mode="before")
    @classmethod
    def trim_full_name(cls, value):
        return value.strip() if isinstance(value, str) else value


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
