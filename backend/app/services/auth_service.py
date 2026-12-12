from datetime import datetime, timezone
from typing import Any, Dict
from fastapi import HTTPException, status
import jwt
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_refresh_token,
    hash_password,
    verify_password,
)
from app.repositories.auth_repository import AuthRepository
from app.repositories.staff_repository import StaffRepository
from app.schemas.auth import (
    AuthSessionResponse,
    AuthUserResponse,
    GymSummaryResponse,
    LoginRequest,
    OwnerRegisterRequest,
    StaffRegisterRequest,
)
from app.schemas.common import UserRole


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _serialize_user(doc: Dict[str, Any]) -> AuthUserResponse:
    return AuthUserResponse(
        id=str(doc["_id"]),
        gymId=str(doc["gymId"]),
        staffId=doc.get("staffId"),
        name=doc["name"],
        email=doc["email"],
        phone=doc.get("phone"),
        designation=doc.get("designation"),
        role=UserRole(doc["role"]),
        permissions=list(doc.get("permissions", [])),
        isActive=bool(doc.get("isActive", True)),
        profilePhotoUrl=doc.get("profilePhotoUrl"),
    )


def _serialize_gym(doc: Dict[str, Any]) -> GymSummaryResponse:
    return GymSummaryResponse(
        id=str(doc["_id"]),
        name=doc["name"],
        phone=doc.get("phone", ""),
        email=doc.get("email", ""),
        address=doc.get("address", ""),
        timezone=doc.get("timezone", "Asia/Kolkata"),
        currency=doc.get("currency", "INR"),
        status=doc.get("status", "ACTIVE"),
    )


def _build_token_pair(user_doc: Dict[str, Any]) -> tuple[str, str]:
    claims = {
        "sub": str(user_doc["_id"]),
        "gymId": str(user_doc["gymId"]),
        "role": user_doc["role"],
        "tokenVersion": int(user_doc.get("tokenVersion", 0)),
    }
    return create_access_token(claims), create_refresh_token(claims)


class AuthService:
    """Handles owner registration, verified staff onboarding, login, refresh, and logout."""

    def __init__(self, db: Database) -> None:
        self.repo = AuthRepository(db)
        self.staff_repo = StaffRepository(db)

    def register_owner(self, payload: OwnerRegisterRequest) -> tuple[AuthSessionResponse, str, str]:
        existing = self.repo.find_user_by_email(payload.email)
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "EMAIL_EXISTS",
                    "message": "An account with this email already exists.",
                },
            )

        password_hash = hash_password(payload.password)
        try:
            user_doc, gym_doc = self.repo.create_gym_and_owner(
                gym_name=payload.gymName,
                owner_name=payload.ownerName,
                email=payload.email,
                password_hash=password_hash,
            )
        except DuplicateKeyError:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "EMAIL_EXISTS",
                    "message": "An account with this email already exists.",
                },
            )

        access_token, refresh_token = _build_token_pair(user_doc)
        session = AuthSessionResponse(
            user=_serialize_user(user_doc),
            gym=_serialize_gym(gym_doc),
        )
        return session, access_token, refresh_token

    def register_staff(self, payload: StaffRegisterRequest) -> tuple[AuthSessionResponse, str, str]:
        # 1. Verify Staff ID exists
        staff_by_code = self.staff_repo.find_staff_by_code(payload.staffId)
        if staff_by_code is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_STAFF_ID",
                    "message": "Invalid Staff ID. Check the Staff ID provided by your gym owner.",
                },
            )

        # 2. Verify Email matches the exact email registered by the owner
        if staff_by_code["email"] != payload.email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "EMAIL_MISMATCH",
                    "message": "This email does not match the Staff ID registered by your gym owner.",
                },
            )

        # 3. Verify registration & invitation status
        reg_status = staff_by_code.get("registrationStatus")
        if reg_status == "ACTIVE":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "ALREADY_REGISTERED",
                    "message": "This staff account has already been registered. Please sign in.",
                },
            )
        if reg_status == "REVOKED":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "INVITATION_REVOKED",
                    "message": "This staff invitation was revoked by the gym owner.",
                },
            )

        # 4. Verify gym is active (prevents cross-gym or deactivated gym onboarding)
        gym_doc = self.repo.find_gym_by_id(staff_by_code["gymId"])
        if gym_doc is None or gym_doc.get("status") != "ACTIVE":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "GYM_INACTIVE",
                    "message": "This gym workspace is inactive.",
                },
            )

        # 5. Verify pending OTP invitation exists, has not expired, and passes attempt limits
        invitation = self.staff_repo.get_active_pending_invitation(
            staff_by_code["gymId"],
            staff_by_code["_id"],
            staff_by_code["staffId"],
            staff_by_code["email"],
        )
        if invitation is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVITATION_NOT_FOUND",
                    "message": "No active invitation OTP found. Ask your gym owner to resend an invitation.",
                },
            )

        now = datetime.now(timezone.utc)
        if _ensure_utc(invitation["expiresAt"]) < now:
            self.staff_repo.mark_invitation_expired(invitation["_id"])
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "OTP_EXPIRED",
                    "message": "Verification OTP has expired. Ask your gym owner to resend an OTP.",
                },
            )

        attempt_count = int(invitation.get("attemptCount", 0))
        max_attempts = int(invitation.get("maxAttempts", 5))
        if attempt_count >= max_attempts:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "OTP_ATTEMPTS_EXCEEDED",
                    "message": "Too many incorrect OTP attempts. Ask your gym owner to resend an invitation.",
                },
            )

        if not verify_password(payload.otp, invitation["otpHash"]):
            next_attempts = attempt_count + 1
            self.staff_repo.increment_invitation_attempts(
                invitation["_id"], mark_locked=(next_attempts >= max_attempts)
            )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_OTP",
                    "message": "Invalid email verification OTP.",
                },
            )

        # 6. Prevent email conflict against unrelated user accounts
        existing_user = self.repo.find_user_by_email(staff_by_code["email"])
        linked_user_id = staff_by_code.get("userId")
        if existing_user is not None and existing_user["_id"] != linked_user_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "EMAIL_EXISTS",
                    "message": "An account with this email already exists.",
                },
            )

        # 7. Consume OTP and create/activate staff credentials bound to staff_by_code["gymId"]
        password_hash = hash_password(payload.password)
        user_doc = self.repo.create_or_activate_staff_user(
            gym_id=staff_by_code["gymId"],
            staff_record_id=staff_by_code["_id"],
            staff_id=staff_by_code["staffId"],
            name=staff_by_code["fullName"],
            email=staff_by_code["email"],
            phone=staff_by_code["phone"],
            designation=staff_by_code["designation"],
            password_hash=password_hash,
            permissions=list(staff_by_code.get("permissions", [])),
            existing_user_id=linked_user_id,
        )
        self.staff_repo.mark_invitation_used(invitation["_id"])
        self.staff_repo.mark_staff_registered(
            gym_id=staff_by_code["gymId"],
            staff_record_id=staff_by_code["_id"],
            user_id=user_doc["_id"],
        )

        access_token, refresh_token = _build_token_pair(user_doc)
        session = AuthSessionResponse(
            user=_serialize_user(user_doc),
            gym=_serialize_gym(gym_doc),
        )
        return session, access_token, refresh_token

    def login(self, payload: LoginRequest) -> tuple[AuthSessionResponse, str, str]:
        user_doc = self.repo.find_user_by_email(payload.email)
        if user_doc is None or not verify_password(payload.password, user_doc.get("passwordHash", "")):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "INVALID_CREDENTIALS",
                    "message": "Invalid email or password.",
                },
            )

        if not user_doc.get("isActive", False):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "ACCOUNT_INACTIVE",
                    "message": "This account has been deactivated. Contact your gym owner.",
                },
            )

        if payload.role is not None and user_doc.get("role") != payload.role.value:
            expected_label = "Gym Owner" if user_doc.get("role") == "OWNER" else "Authorized Staff"
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "ROLE_MISMATCH",
                    "message": f"This account is registered as {expected_label}. Select {expected_label} in the role dropdown.",
                },
            )

        gym_doc = self.repo.find_gym_by_id(user_doc["gymId"])
        if gym_doc is None or gym_doc.get("status") != "ACTIVE":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "GYM_INACTIVE",
                    "message": "This gym workspace is inactive.",
                },
            )

        self.repo.update_last_login(user_doc["_id"])
        access_token, refresh_token = _build_token_pair(user_doc)
        session = AuthSessionResponse(
            user=_serialize_user(user_doc),
            gym=_serialize_gym(gym_doc),
        )
        return session, access_token, refresh_token

    def refresh_session(self, refresh_token: str) -> tuple[AuthSessionResponse, str, str]:
        try:
            payload = decode_refresh_token(refresh_token)
        except jwt.PyJWTError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "TOKEN_EXPIRED",
                    "message": "Session expired. Please sign in again.",
                },
            )

        if payload.get("type") != "refresh":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "UNAUTHORIZED", "message": "Invalid refresh token."},
            )

        user_doc = self.repo.find_user_by_id(str(payload.get("sub", "")))
        if user_doc is None or not user_doc.get("isActive", False):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "UNAUTHORIZED", "message": "Account unavailable."},
            )

        if int(user_doc.get("tokenVersion", 0)) != int(payload.get("tokenVersion", -1)):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "SESSION_REVOKED", "message": "Session has been logged out."},
            )

        gym_doc = self.repo.find_gym_by_id(user_doc["gymId"])
        if gym_doc is None or gym_doc.get("status") != "ACTIVE":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "GYM_INACTIVE", "message": "Gym workspace is inactive."},
            )

        new_access, new_refresh = _build_token_pair(user_doc)
        session = AuthSessionResponse(
            user=_serialize_user(user_doc),
            gym=_serialize_gym(gym_doc),
        )
        return session, new_access, new_refresh

    def get_session(self, user_id: str) -> AuthSessionResponse:
        user_doc = self.repo.find_user_by_id(user_id)
        if user_doc is None or not user_doc.get("isActive", False):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "UNAUTHORIZED", "message": "Authentication required."},
            )
        gym_doc = self.repo.find_gym_by_id(user_doc["gymId"])
        if gym_doc is None or gym_doc.get("status") != "ACTIVE":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "GYM_INACTIVE", "message": "Gym workspace is inactive."},
            )
        return AuthSessionResponse(
            user=_serialize_user(user_doc),
            gym=_serialize_gym(gym_doc),
        )

    def revoke_user_session(self, user_id: str) -> None:
        self.repo.increment_token_version(user_id)
