"""Password hashing and JWT helpers."""
from datetime import datetime, timedelta, timezone

import jwt
from passlib.context import CryptContext

from app.core.config import get_settings
from app.core.errors import AppError

_pwd = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    return _pwd.hash(password)


def verify_password(password: str, hashed: str | None) -> bool:
    if not hashed:
        return False
    try:
        return _pwd.verify(password, hashed)
    except ValueError:
        return False


def create_access_token(user_id: str, *, minutes: int | None = None, extra: dict | None = None) -> str:
    s = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "iss": s.jwt_issuer,
        "iat": now,
        "exp": now + timedelta(minutes=minutes or s.access_token_minutes),
        **(extra or {}),
    }
    return jwt.encode(payload, s.jwt_secret, algorithm=s.jwt_algorithm)


def decode_access_token(token: str) -> dict:
    s = get_settings()
    try:
        return jwt.decode(
            token, s.jwt_secret, algorithms=[s.jwt_algorithm], issuer=s.jwt_issuer,
            options={"require": ["sub", "exp", "iss"]},
        )
    except jwt.ExpiredSignatureError:
        raise AppError("TOKEN_EXPIRED", "Token has expired", 401)
    except jwt.InvalidTokenError:
        raise AppError("TOKEN_INVALID", "Invalid authentication token", 401)
