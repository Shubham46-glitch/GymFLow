from dataclasses import dataclass
from typing import List
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from pymongo.database import Database
from app.core.config import get_settings
from app.core.security import decode_access_token
from app.db.mongo import get_database
from app.repositories.auth_repository import AuthRepository
from app.schemas.common import StaffPermission, UserRole

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class AuthContext:
    user_id: str
    gym_id: str
    role: UserRole
    permissions: List[str]
    token_version: int


def _extract_access_token(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None,
) -> str | None:
    settings = get_settings()
    cookie_token = request.cookies.get(settings.access_cookie_name)
    if cookie_token:
        return cookie_token
    if credentials and credentials.credentials:
        return credentials.credentials
    return None


def get_current_auth(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Database = Depends(get_database),
) -> AuthContext:
    """Validate HttpOnly JWT cookie (or Bearer token) against live user & gym state."""
    token = _extract_access_token(request, credentials)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHORIZED", "message": "Authentication required."},
        )

    try:
        payload = decode_access_token(token)
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_EXPIRED", "message": "Invalid or expired access token."},
        )

    if payload.get("type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHORIZED", "message": "Invalid token type."},
        )

    repo = AuthRepository(db)
    user_doc = repo.find_user_by_id(str(payload.get("sub", "")))
    if user_doc is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHORIZED", "message": "Authenticated user not found."},
        )

    if not user_doc.get("isActive", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "ACCOUNT_INACTIVE", "message": "Account has been deactivated."},
        )

    if int(user_doc.get("tokenVersion", 0)) != int(payload.get("tokenVersion", -1)):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "SESSION_REVOKED", "message": "Session invalidated. Please sign in again."},
        )

    gym_doc = repo.find_gym_by_id(user_doc["gymId"])
    if gym_doc is None or gym_doc.get("status") != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "GYM_INACTIVE", "message": "Gym workspace is inactive."},
        )

    return AuthContext(
        user_id=str(user_doc["_id"]),
        gym_id=str(user_doc["gymId"]),
        role=UserRole(user_doc["role"]),
        permissions=list(user_doc.get("permissions", [])),
        token_version=int(user_doc.get("tokenVersion", 0)),
    )


def require_owner(auth: AuthContext = Depends(get_current_auth)) -> AuthContext:
    """Restrict access exclusively to Gym Owner accounts."""
    if auth.role != UserRole.OWNER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "Owner access required."},
        )
    return auth


def require_permission(*required: StaffPermission):
    """Enforce granular owner-controlled permissions for staff while allowing owners."""

    def dependency(auth: AuthContext = Depends(get_current_auth)) -> AuthContext:
        if auth.role == UserRole.OWNER:
            return auth
        missing = [perm.value for perm in required if perm.value not in auth.permissions]
        if missing:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "FORBIDDEN",
                    "message": f"Missing required permission: {', '.join(missing)}",
                },
            )
        return auth

    return dependency


def require_any_permission(*allowed: StaffPermission):
    """Allow access if the caller is Owner or holds at least one of the specified permissions."""

    def dependency(auth: AuthContext = Depends(get_current_auth)) -> AuthContext:
        if auth.role == UserRole.OWNER:
            return auth
        if any(perm.value in auth.permissions for perm in allowed):
            return auth
        needed = ", ".join(perm.value for perm in allowed)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN",
                "message": f"Missing one of required permissions: {needed}",
            },
        )

    return dependency
