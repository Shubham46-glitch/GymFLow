from datetime import datetime, timedelta, timezone
from typing import Any, Dict
import bcrypt
import jwt
from app.core.config import get_settings


def hash_password(plain_password: str) -> str:
    """Hash a plain-text password using bcrypt."""
    settings = get_settings()
    salt = bcrypt.gensalt(rounds=settings.bcrypt_rounds)
    return bcrypt.hashpw(plain_password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plain-text password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            password_hash.encode("utf-8"),
        )
    except ValueError:
        return False


def create_access_token(payload: Dict[str, Any]) -> str:
    """Create a short-lived signed JWT access token."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    claims = {
        **payload,
        "type": "access",
        "iat": now,
        "exp": now + timedelta(minutes=settings.jwt_access_expire_minutes),
    }
    return jwt.encode(claims, settings.jwt_access_secret, algorithm="HS256")


def create_refresh_token(payload: Dict[str, Any]) -> str:
    """Create a longer-lived signed JWT refresh token."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    claims = {
        **payload,
        "type": "refresh",
        "iat": now,
        "exp": now + timedelta(days=settings.jwt_refresh_expire_days),
    }
    return jwt.encode(claims, settings.jwt_refresh_secret, algorithm="HS256")


def decode_access_token(token: str) -> Dict[str, Any]:
    """Decode and validate an access JWT token."""
    settings = get_settings()
    return jwt.decode(token, settings.jwt_access_secret, algorithms=["HS256"])


def decode_refresh_token(token: str) -> Dict[str, Any]:
    """Decode and validate a refresh JWT token."""
    settings = get_settings()
    return jwt.decode(token, settings.jwt_refresh_secret, algorithms=["HS256"])
