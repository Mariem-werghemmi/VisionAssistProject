
from datetime import datetime, timedelta, timezone

import bcrypt
from jose import jwt

from app.core.config import settings

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode(), hashed.encode())


def create_access_token(subject: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=ACCESS_TOKEN_EXPIRE_MINUTES
    )
    return jwt.encode(
        {"sub": subject, "exp": expire},
        settings.SECRET_KEY,
        algorithm=ALGORITHM,
    )


def decode_token(token: str) -> dict:
    return jwt.decode(
        token,
        settings.SECRET_KEY,
        algorithms=[ALGORITHM],
    )


# ---------------------------------------------------------------------------
# Jeton du téléphone du porteur
# Même clé de signature que les comptes, mais une portée unique : envoyer des
# positions pour UNE paire de lunettes. Le sujet « device:<id> » n'est pas un
# identifiant d'utilisateur : ce jeton ne donne accès à aucune autre route.
# ---------------------------------------------------------------------------
PHONE_TOKEN_SCOPE = "positions:write"
PHONE_TOKEN_EXPIRE_DAYS = 365


def create_phone_token(device_id: int, version: int) -> str:
    expire = datetime.now(timezone.utc) + timedelta(days=PHONE_TOKEN_EXPIRE_DAYS)
    return jwt.encode(
        {"sub": f"device:{device_id}", "scope": PHONE_TOKEN_SCOPE, "ver": version, "exp": expire},
        settings.SECRET_KEY,
        algorithm=ALGORITHM,
    )


def decode_phone_token(token: str) -> tuple[int, int]:
    """Renvoie (device_id, version). Lève ValueError si le jeton n'est pas un jeton téléphone."""
    claims = decode_token(token)
    subject = str(claims.get("sub", ""))
    if claims.get("scope") != PHONE_TOKEN_SCOPE or not subject.startswith("device:"):
        raise ValueError("Jeton non destiné à l'envoi de positions")
    return int(subject.removeprefix("device:")), int(claims["ver"])
