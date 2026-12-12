from datetime import datetime, timezone
from html import escape
import logging
import secrets
from typing import Any, Dict, List, Literal
from bson import ObjectId
from fastapi import HTTPException, status
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError
from app.core.config import get_settings
from app.core.security import hash_password
from app.deps.auth import AuthContext
from app.repositories.auth_repository import AuthRepository
from app.repositories.staff_repository import StaffRepository
from app.schemas.common import RegistrationStatus, SalaryType, UserRole
from app.schemas.staff import (
    StaffCreateRequest,
    StaffPermissionsUpdateRequest,
    StaffRecordResponse,
    StaffStatusUpdateRequest,
    StaffUpdateRequest,
)
from app.services.activity_logger import log_staff_activity
from app.services.email_service import send_email

logger = logging.getLogger("gymflow.staff")


def _iso(dt: Any) -> str | None:
    if dt is None:
        return None
    if isinstance(dt, datetime):
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    return str(dt)


def _generate_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


class StaffService:
    """Owner-controlled staff creation, invitation OTPs, permissions, and lifecycle management."""

    def __init__(self, db: Database) -> None:
        self.db = db
        self.repo = StaffRepository(db)
        self.auth_repo = AuthRepository(db)

    def _serialize(
        self,
        doc: Dict[str, Any],
        otp_delivery_status: Literal["email", "dev_console", "failed"] | None = None,
        include_salary: bool = True,
    ) -> StaffRecordResponse:
        latest_inv = self.repo.get_latest_invitation(doc["gymId"], doc["_id"])
        inv_exp = (
            _iso(latest_inv["expiresAt"])
            if latest_inv and latest_inv.get("status") == "PENDING"
            else None
        )
        raw_salary_type = doc.get("salaryType") or SalaryType.MONTHLY.value
        return StaffRecordResponse(
            id=str(doc["_id"]),
            gymId=str(doc["gymId"]),
            userId=str(doc["userId"]) if doc.get("userId") else None,
            staffId=doc["staffId"],
            fullName=doc["fullName"],
            email=doc["email"],
            phone=doc["phone"],
            designation=doc["designation"],
            joiningDate=doc.get("joiningDate") or (_iso(doc.get("createdAt")) or "")[:10],
            profilePhotoUrl=doc.get("profilePhotoUrl"),
            salaryType=SalaryType(raw_salary_type) if include_salary else None,
            baseSalary=int(doc.get("baseSalary", 0)) if include_salary else None,
            hourlyRate=int(doc.get("hourlyRate", 0)) if include_salary else None,
            notes=doc.get("notes"),
            permissions=list(doc.get("permissions", [])),
            registrationStatus=RegistrationStatus(doc["registrationStatus"]),
            isActive=bool(doc.get("isActive", False)),
            invitationExpiresAt=inv_exp,
            registeredAt=_iso(doc.get("registeredAt")),
            otpDeliveryStatus=otp_delivery_status,
            createdAt=_iso(doc["createdAt"]) or "",
            updatedAt=_iso(doc["updatedAt"]) or "",
        )

    def _dispatch_invitation_email(
        self,
        *,
        gym_name: str,
        full_name: str,
        email: str,
        staff_id: str,
        otp: str,
        expire_minutes: int,
    ) -> Literal["email", "dev_console", "failed"]:
        settings = get_settings()
        subject = f"{gym_name} — Your GymFlow Staff Registration Code ({staff_id})"
        html_body = (
            f"<p>Hello {escape(full_name)},</p>"
            f"<p>You have been invited as staff for <strong>{escape(gym_name)}</strong> on GymFlow.</p>"
            f"<p><strong>Staff ID:</strong> {escape(staff_id)}<br/>"
            f"<strong>Verification OTP:</strong> {escape(otp)} (valid for {expire_minutes} minutes)</p>"
            "<p>Open the GymFlow Staff Registration page to set your password and activate access.</p>"
        )
        try:
            sent = send_email(email, subject, html_body)
        except Exception as exc:
            logger.warning("Failed to send staff invitation email to %s: %s", email, exc)
            sent = False

        if sent:
            return "email"

        if not settings.is_production:
            # Never return OTPs in API responses; log in development server console only when SMTP is disabled/failed
            logger.info(
                "[DEV INVITE OTP] gym=%s staffId=%s email=%s otp=%s",
                gym_name,
                staff_id,
                email,
                otp,
            )
            return "dev_console"

        return "failed"

    def _assert_can_manage_target(self, auth: AuthContext, target: Dict[str, Any]) -> None:
        if target.get("userId") and str(target["userId"]) == auth.user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "SELF_MODIFICATION_FORBIDDEN",
                    "message": "Staff cannot modify their own permissions or access status.",
                },
            )

    def list_staff(
        self,
        auth: AuthContext,
        *,
        search: str | None = None,
        registration_status: str | None = None,
        account_status: str | None = None,
    ) -> List[StaffRecordResponse]:
        gym_oid = ObjectId(auth.gym_id)
        docs = self.repo.list_staff_for_gym(gym_oid)
        q = (search or "").strip().lower()

        filtered: List[StaffRecordResponse] = []
        for doc in docs:
            if registration_status and registration_status != "ALL":
                if doc.get("registrationStatus") != registration_status:
                    continue
            if account_status and account_status != "ALL":
                if account_status == "ACTIVE" and not doc.get("isActive", False):
                    continue
                if account_status == "DEACTIVATED" and (
                    doc.get("isActive", False) or doc.get("registrationStatus") != "ACTIVE"
                ):
                    continue
            if q:
                haystack = " ".join(
                    [
                        doc.get("fullName", ""),
                        doc.get("email", ""),
                        doc.get("phone", ""),
                        doc.get("staffId", ""),
                        doc.get("designation", ""),
                    ]
                ).lower()
                if q not in haystack:
                    continue
            filtered.append(self._serialize(doc, include_salary=(auth.role == UserRole.OWNER)))
        return filtered

    def get_staff_profile(self, auth: AuthContext, staff_record_id: str) -> StaffRecordResponse:
        gym_oid = ObjectId(auth.gym_id)
        target = self._get_staff_or_404(gym_oid, staff_record_id)
        return self._serialize(target, include_salary=(auth.role == UserRole.OWNER))

    def create_staff(self, auth: AuthContext, payload: StaffCreateRequest) -> StaffRecordResponse:
        gym_oid = ObjectId(auth.gym_id)
        gym_doc = self.auth_repo.find_gym_by_id(gym_oid)
        if gym_doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Gym not found."})

        # Ensure staff cannot grant permissions they do not hold themselves
        perm_values = [p.value for p in payload.permissions]
        if auth.role != UserRole.OWNER:
            disallowed = [p for p in perm_values if p not in auth.permissions]
            if disallowed:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail={
                        "code": "PRIVILEGE_ESCALATION",
                        "message": "Cannot grant permissions you do not hold.",
                    },
                )

        if self.repo.find_staff_by_email_in_gym(gym_oid, payload.email) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "EMAIL_EXISTS", "message": "A staff record with this email already exists."},
            )
        if self.auth_repo.find_user_by_email(payload.email) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "EMAIL_EXISTS", "message": "An account with this email already exists."},
            )

        staff_id = self.repo.generate_unique_staff_id(gym_oid)
        try:
            doc = self.repo.create_staff_record(
                gym_id=gym_oid,
                staff_id=staff_id,
                full_name=payload.fullName,
                email=payload.email,
                phone=payload.phone,
                designation=payload.designation,
                joining_date=payload.joiningDate,
                profile_photo_url=payload.profilePhotoUrl,
                salary_type=payload.salaryType.value,
                base_salary=payload.baseSalary,
                hourly_rate=payload.hourlyRate,
                notes=payload.notes.strip() if payload.notes else None,
                permissions=perm_values,
                created_by=ObjectId(auth.user_id),
            )
        except DuplicateKeyError:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "CONFLICT", "message": "Duplicate staff email or Staff ID."},
            )

        actor_doc = self.auth_repo.find_user_by_id(auth.user_id)
        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_doc["name"] if actor_doc else "Owner",
            actor_role=auth.role.value,
            action_type="STAFF_CREATED",
            description=f"Invited {doc['fullName']} ({staff_id}) as {doc['designation']}.",
            entity_type="STAFF",
            entity_id=str(doc["_id"]),
            staff_record_id=doc["_id"],
            staff_code=staff_id,
        )

        settings = get_settings()
        otp = _generate_otp()
        self.repo.create_invitation(
            gym_id=gym_oid,
            staff_record_id=doc["_id"],
            staff_id=staff_id,
            email=payload.email,
            otp_hash=hash_password(otp),
            expire_minutes=settings.staff_otp_expire_minutes,
            max_attempts=settings.staff_otp_max_attempts,
        )
        delivery_status = self._dispatch_invitation_email(
            gym_name=gym_doc["name"],
            full_name=doc["fullName"],
            email=doc["email"],
            staff_id=staff_id,
            otp=otp,
            expire_minutes=settings.staff_otp_expire_minutes,
        )
        return self._serialize(doc, otp_delivery_status=delivery_status)

    def _get_staff_or_404(self, gym_id: ObjectId, staff_record_id: str) -> Dict[str, Any]:
        doc = self.repo.find_staff_by_id_in_gym(gym_id, staff_record_id)
        if doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "NOT_FOUND", "message": "Staff record not found."},
            )
        return doc

    def update_staff(
        self, auth: AuthContext, staff_record_id: str, payload: StaffUpdateRequest
    ) -> StaffRecordResponse:
        gym_oid = ObjectId(auth.gym_id)
        target = self._get_staff_or_404(gym_oid, staff_record_id)
        self._assert_can_manage_target(auth, target)

        updates: Dict[str, Any] = {}
        if payload.fullName is not None:
            updates["fullName"] = payload.fullName
        if payload.phone is not None:
            updates["phone"] = payload.phone
        if payload.designation is not None:
            updates["designation"] = payload.designation
        if payload.joiningDate is not None:
            updates["joiningDate"] = payload.joiningDate
        if payload.profilePhotoUrl is not None:
            updates["profilePhotoUrl"] = payload.profilePhotoUrl
        if payload.salaryType is not None:
            updates["salaryType"] = payload.salaryType.value
        if payload.baseSalary is not None:
            updates["baseSalary"] = int(payload.baseSalary)
        if payload.hourlyRate is not None:
            updates["hourlyRate"] = int(payload.hourlyRate)
        if payload.notes is not None:
            updates["notes"] = payload.notes.strip() or None
        if payload.email is not None and payload.email != target["email"]:
            if self.repo.find_staff_by_email_in_gym(gym_oid, payload.email) is not None:
                raise HTTPException(
                    status_code=409,
                    detail={"code": "EMAIL_EXISTS", "message": "Email already assigned to another staff member."},
                )
            existing_user = self.auth_repo.find_user_by_email(payload.email)
            if existing_user is not None and existing_user["_id"] != target.get("userId"):
                raise HTTPException(
                    status_code=409,
                    detail={"code": "EMAIL_EXISTS", "message": "Email already in use."},
                )
            updates["email"] = payload.email

        if not updates:
            return self._serialize(target)

        updated = self.repo.update_staff_details(
            gym_id=gym_oid,
            staff_record_id=target["_id"],
            updates=updates,
            linked_user_id=target.get("userId"),
        )
        assert updated is not None
        actor_doc = self.auth_repo.find_user_by_id(auth.user_id)
        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_doc["name"] if actor_doc else "Owner",
            actor_role=auth.role.value,
            action_type="STAFF_UPDATED",
            description=f"Updated profile details for {updated['fullName']} ({updated['staffId']}).",
            entity_type="STAFF",
            entity_id=str(updated["_id"]),
            staff_record_id=updated["_id"],
            staff_code=updated["staffId"],
        )
        return self._serialize(updated, include_salary=(auth.role == UserRole.OWNER))

    def update_permissions(
        self, auth: AuthContext, staff_record_id: str, payload: StaffPermissionsUpdateRequest
    ) -> StaffRecordResponse:
        gym_oid = ObjectId(auth.gym_id)
        target = self._get_staff_or_404(gym_oid, staff_record_id)
        self._assert_can_manage_target(auth, target)

        perm_values = list(dict.fromkeys(p.value for p in payload.permissions))
        if auth.role != UserRole.OWNER:
            disallowed = [p for p in perm_values if p not in auth.permissions]
            if disallowed:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail={
                        "code": "PRIVILEGE_ESCALATION",
                        "message": "Cannot grant permissions you do not hold.",
                    },
                )

        updated = self.repo.update_staff_permissions(
            gym_id=gym_oid,
            staff_record_id=target["_id"],
            permissions=perm_values,
            linked_user_id=target.get("userId"),
        )
        assert updated is not None
        actor_doc = self.auth_repo.find_user_by_id(auth.user_id)
        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_doc["name"] if actor_doc else "Owner",
            actor_role=auth.role.value,
            action_type="PERMISSIONS_UPDATED",
            description=f"Updated permissions for {updated['fullName']} ({updated['staffId']}) to {len(perm_values)} permissions.",
            entity_type="STAFF",
            entity_id=str(updated["_id"]),
            staff_record_id=updated["_id"],
            staff_code=updated["staffId"],
        )
        return self._serialize(updated, include_salary=(auth.role == UserRole.OWNER))

    def update_status(
        self, auth: AuthContext, staff_record_id: str, payload: StaffStatusUpdateRequest
    ) -> StaffRecordResponse:
        gym_oid = ObjectId(auth.gym_id)
        target = self._get_staff_or_404(gym_oid, staff_record_id)
        self._assert_can_manage_target(auth, target)

        if target.get("registrationStatus") != "ACTIVE":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "NOT_REGISTERED",
                    "message": "Only registered staff accounts can be activated or deactivated.",
                },
            )

        updated = self.repo.update_staff_active_status(
            gym_id=gym_oid,
            staff_record_id=target["_id"],
            is_active=payload.isActive,
            linked_user_id=target.get("userId"),
        )
        assert updated is not None
        actor_doc = self.auth_repo.find_user_by_id(auth.user_id)
        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_doc["name"] if actor_doc else "Owner",
            actor_role=auth.role.value,
            action_type="STAFF_STATUS_CHANGED",
            description=f"{'Activated' if payload.isActive else 'Deactivated'} staff account {updated['fullName']} ({updated['staffId']}).",
            entity_type="STAFF",
            entity_id=str(updated["_id"]),
            staff_record_id=updated["_id"],
            staff_code=updated["staffId"],
        )
        return self._serialize(updated, include_salary=(auth.role == UserRole.OWNER))

    def resend_invitation(self, auth: AuthContext, staff_record_id: str) -> StaffRecordResponse:
        gym_oid = ObjectId(auth.gym_id)
        target = self._get_staff_or_404(gym_oid, staff_record_id)
        self._assert_can_manage_target(auth, target)

        if target.get("registrationStatus") != "PENDING_REGISTRATION":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_STATE",
                    "message": "OTP can only be resent while registration is pending.",
                },
            )

        gym_doc = self.auth_repo.find_gym_by_id(gym_oid)
        settings = get_settings()
        otp = _generate_otp()
        self.repo.create_invitation(
            gym_id=gym_oid,
            staff_record_id=target["_id"],
            staff_id=target["staffId"],
            email=target["email"],
            otp_hash=hash_password(otp),
            expire_minutes=settings.staff_otp_expire_minutes,
            max_attempts=settings.staff_otp_max_attempts,
        )
        delivery_status = self._dispatch_invitation_email(
            gym_name=gym_doc["name"] if gym_doc else "GymFlow",
            full_name=target["fullName"],
            email=target["email"],
            staff_id=target["staffId"],
            otp=otp,
            expire_minutes=settings.staff_otp_expire_minutes,
        )
        return self._serialize(target, otp_delivery_status=delivery_status)

    def revoke_invitation(self, auth: AuthContext, staff_record_id: str) -> StaffRecordResponse:
        gym_oid = ObjectId(auth.gym_id)
        target = self._get_staff_or_404(gym_oid, staff_record_id)
        self._assert_can_manage_target(auth, target)

        if target.get("registrationStatus") != "PENDING_REGISTRATION":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_STATE",
                    "message": "Only pending invitations can be revoked.",
                },
            )

        updated = self.repo.revoke_invitation(gym_id=gym_oid, staff_record_id=target["_id"])
        assert updated is not None
        return self._serialize(updated)

    def reset_staff_access(self, auth: AuthContext, staff_record_id: str) -> StaffRecordResponse:
        gym_oid = ObjectId(auth.gym_id)
        target = self._get_staff_or_404(gym_oid, staff_record_id)
        self._assert_can_manage_target(auth, target)

        updated = self.repo.reset_staff_access(
            gym_id=gym_oid,
            staff_record_id=target["_id"],
            linked_user_id=target.get("userId"),
        )
        assert updated is not None

        gym_doc = self.auth_repo.find_gym_by_id(gym_oid)
        settings = get_settings()
        otp = _generate_otp()
        self.repo.create_invitation(
            gym_id=gym_oid,
            staff_record_id=updated["_id"],
            staff_id=updated["staffId"],
            email=updated["email"],
            otp_hash=hash_password(otp),
            expire_minutes=settings.staff_otp_expire_minutes,
            max_attempts=settings.staff_otp_max_attempts,
        )
        delivery_status = self._dispatch_invitation_email(
            gym_name=gym_doc["name"] if gym_doc else "GymFlow",
            full_name=updated["fullName"],
            email=updated["email"],
            staff_id=updated["staffId"],
            otp=otp,
            expire_minutes=settings.staff_otp_expire_minutes,
        )
        return self._serialize(updated, otp_delivery_status=delivery_status)
