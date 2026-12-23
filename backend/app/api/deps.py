from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import decode_access_token
from app.database.session import get_db
from app.models import User

_bearer = HTTPBearer(auto_error=False)


def get_current_user(creds: HTTPAuthorizationCredentials | None = Depends(_bearer), db: Session = Depends(get_db)) -> User:
    if creds is None or creds.scheme.lower() != "bearer":
        raise AppError("NOT_AUTHENTICATED", "Missing bearer token", 401)
    claims = decode_access_token(creds.credentials)
    user = db.get(User, claims["sub"])
    if not user:
        raise AppError("TOKEN_INVALID", "User no longer exists", 401)
    return user


def bearer_token(request: Request) -> str:
    return request.headers.get("authorization", "").split(" ", 1)[-1]
