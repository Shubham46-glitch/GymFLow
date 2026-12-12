from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
import jwt
from pymongo.database import Database
from app.core.config import get_settings
from app.core.security import decode_access_token, decode_refresh_token
from app.db.mongo import get_database
from app.deps.auth import AuthContext, get_current_auth
from app.schemas.auth import LoginRequest, OwnerRegisterRequest, StaffRegisterRequest
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.access_cookie_name,
        value=access_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.jwt_access_expire_minutes * 60,
        path="/",
    )
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=refresh_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.jwt_refresh_expire_days * 86400,
        path="/",
    )


def _clear_auth_cookies(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=settings.access_cookie_name,
        path="/",
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
    )
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path="/",
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
    )


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_owner(
    payload: OwnerRegisterRequest,
    response: Response,
    db: Database = Depends(get_database),
):
    """Create a new gym and its primary Gym Owner account, returning an HttpOnly session."""
    service = AuthService(db)
    session, access_token, refresh_token = service.register_owner(payload)
    _set_auth_cookies(response, access_token, refresh_token)
    return {"success": True, "data": session.model_dump()}


@router.post("/staff/register", status_code=status.HTTP_201_CREATED)
def register_staff(
    payload: StaffRegisterRequest,
    response: Response,
    db: Database = Depends(get_database),
):
    """Verify Staff ID + registered email + OTP, create login credentials, and sign in."""
    service = AuthService(db)
    session, access_token, refresh_token = service.register_staff(payload)
    _set_auth_cookies(response, access_token, refresh_token)
    return {"success": True, "data": session.model_dump()}


@router.post("/login")
def login(
    payload: LoginRequest,
    response: Response,
    db: Database = Depends(get_database),
):
    """Authenticate Gym Owner or Authorized Staff and issue HttpOnly JWT cookies."""
    service = AuthService(db)
    session, access_token, refresh_token = service.login(payload)
    _set_auth_cookies(response, access_token, refresh_token)
    return {"success": True, "data": session.model_dump()}


@router.post("/refresh")
def refresh_session(
    request: Request,
    response: Response,
    db: Database = Depends(get_database),
):
    """Rotate access and refresh JWT cookies using a valid refresh cookie."""
    settings = get_settings()
    refresh_token = request.cookies.get(settings.refresh_cookie_name)
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHORIZED", "message": "Refresh token missing."},
        )
    service = AuthService(db)
    session, new_access, new_refresh = service.refresh_session(refresh_token)
    _set_auth_cookies(response, new_access, new_refresh)
    return {"success": True, "data": session.model_dump()}


@router.get("/me")
def get_me(
    auth: AuthContext = Depends(get_current_auth),
    db: Database = Depends(get_database),
):
    """Protected endpoint returning the current authenticated user and gym workspace."""
    service = AuthService(db)
    session = service.get_session(auth.user_id)
    return {"success": True, "data": session.model_dump()}


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Database = Depends(get_database),
):
    """Invalidate server tokenVersion and clear HttpOnly auth cookies."""
    settings = get_settings()
    access_token = request.cookies.get(settings.access_cookie_name)
    refresh_token = request.cookies.get(settings.refresh_cookie_name)

    user_id: str | None = None
    if access_token:
        try:
            user_id = str(decode_access_token(access_token).get("sub", ""))
        except jwt.PyJWTError:
            user_id = None
    if not user_id and refresh_token:
        try:
            user_id = str(decode_refresh_token(refresh_token).get("sub", ""))
        except jwt.PyJWTError:
            user_id = None

    if user_id:
        AuthService(db).revoke_user_session(user_id)

    _clear_auth_cookies(response)
    return {"success": True, "data": {"message": "Signed out successfully."}}
