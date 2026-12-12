from datetime import datetime, timedelta, timezone
import secrets
import string
from typing import Any, Dict, List, Optional
from bson import ObjectId
from bson.errors import InvalidId
from pymongo import DESCENDING
from pymongo.database import Database


def generate_staff_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    suffix = "".join(secrets.choice(alphabet) for _ in range(6))
    return f"STF-{suffix}"


class StaffRepository:
    """gymId-isolated persistence for staff records and OTP invitations."""

    def __init__(self, db: Database) -> None:
        self.db = db

    @staticmethod
    def _to_object_id(value: Any) -> Optional[ObjectId]:
        if isinstance(value, ObjectId):
            return value
        try:
            return ObjectId(str(value))
        except (InvalidId, TypeError):
            return None

    def generate_unique_staff_id(self, gym_id: ObjectId) -> str:
        for _ in range(15):
            candidate = generate_staff_code()
            exists = self.db.staff.find_one({"gymId": gym_id, "staffId": candidate})
            if exists is None:
                return candidate
        raise RuntimeError("Failed to generate a unique Staff ID.")

    def find_staff_by_email_in_gym(self, gym_id: ObjectId, email: str) -> Optional[Dict[str, Any]]:
        return self.db.staff.find_one({"gymId": gym_id, "email": email.strip().lower()})

    def find_staff_by_id_in_gym(self, gym_id: ObjectId, staff_record_id: str) -> Optional[Dict[str, Any]]:
        oid = self._to_object_id(staff_record_id)
        if oid is None:
            return None
        return self.db.staff.find_one({"_id": oid, "gymId": gym_id})

    def find_staff_by_code_and_email(self, staff_id: str, email: str) -> Optional[Dict[str, Any]]:
        return self.db.staff.find_one(
            {
                "staffId": staff_id.strip().upper(),
                "email": email.strip().lower(),
            }
        )

    def find_staff_by_code(self, staff_id: str) -> Optional[Dict[str, Any]]:
        return self.db.staff.find_one({"staffId": staff_id.strip().upper()})

    def list_staff_for_gym(self, gym_id: ObjectId) -> List[Dict[str, Any]]:
        return list(self.db.staff.find({"gymId": gym_id}).sort("createdAt", DESCENDING))

    def create_staff_record(
        self,
        *,
        gym_id: ObjectId,
        staff_id: str,
        full_name: str,
        email: str,
        phone: str,
        designation: str,
        joining_date: str | None = None,
        profile_photo_url: str | None = None,
        salary_type: str = "MONTHLY",
        base_salary: int = 0,
        hourly_rate: int = 0,
        notes: str | None = None,
        permissions: List[str],
        created_by: ObjectId,
    ) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        doc: Dict[str, Any] = {
            "_id": ObjectId(),
            "gymId": gym_id,
            "userId": None,
            "staffId": staff_id,
            "fullName": full_name,
            "email": email,
            "phone": phone,
            "designation": designation,
            "joiningDate": joining_date or now.date().isoformat(),
            "profilePhotoUrl": profile_photo_url,
            "salaryType": salary_type,
            "baseSalary": int(base_salary),
            "hourlyRate": int(hourly_rate),
            "notes": notes,
            "permissions": permissions,
            "registrationStatus": "PENDING_REGISTRATION",
            "isActive": False,
            "registeredAt": None,
            "createdBy": created_by,
            "createdAt": now,
            "updatedAt": now,
        }
        self.db.staff.insert_one(doc)
        return doc

    def create_invitation(
        self,
        *,
        gym_id: ObjectId,
        staff_record_id: ObjectId,
        staff_id: str,
        email: str,
        otp_hash: str,
        expire_minutes: int,
        max_attempts: int,
    ) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        # Revoke prior pending invitations for this staff record so only the latest OTP is valid
        self.db.staff_invitations.update_many(
            {
                "gymId": gym_id,
                "staffRecordId": staff_record_id,
                "status": "PENDING",
            },
            {"$set": {"status": "REVOKED", "revokedAt": now, "updatedAt": now}},
        )

        inv_doc: Dict[str, Any] = {
            "_id": ObjectId(),
            "gymId": gym_id,
            "staffRecordId": staff_record_id,
            "staffId": staff_id,
            "email": email,
            "otpHash": otp_hash,
            "status": "PENDING",
            "attemptCount": 0,
            "maxAttempts": max_attempts,
            "expiresAt": now + timedelta(minutes=expire_minutes),
            "usedAt": None,
            "revokedAt": None,
            "createdAt": now,
            "updatedAt": now,
        }
        self.db.staff_invitations.insert_one(inv_doc)
        return inv_doc

    def get_latest_invitation(
        self, gym_id: ObjectId, staff_record_id: ObjectId
    ) -> Optional[Dict[str, Any]]:
        cursor = self.db.staff_invitations.find(
            {"gymId": gym_id, "staffRecordId": staff_record_id}
        ).sort("createdAt", DESCENDING)
        docs = list(cursor)
        return docs[0] if docs else None

    def get_active_pending_invitation(
        self, gym_id: ObjectId, staff_record_id: ObjectId, staff_id: str, email: str
    ) -> Optional[Dict[str, Any]]:
        cursor = self.db.staff_invitations.find(
            {
                "gymId": gym_id,
                "staffRecordId": staff_record_id,
                "staffId": staff_id,
                "email": email,
                "status": "PENDING",
            }
        ).sort("createdAt", DESCENDING)
        docs = list(cursor)
        return docs[0] if docs else None

    def increment_invitation_attempts(self, invitation_id: ObjectId, mark_locked: bool) -> None:
        now = datetime.now(timezone.utc)
        update: Dict[str, Any] = {
            "$inc": {"attemptCount": 1},
            "$set": {"updatedAt": now},
        }
        if mark_locked:
            update["$set"]["status"] = "REVOKED"
            update["$set"]["revokedAt"] = now
        self.db.staff_invitations.update_one({"_id": invitation_id}, update)

    def mark_invitation_expired(self, invitation_id: ObjectId) -> None:
        now = datetime.now(timezone.utc)
        self.db.staff_invitations.update_one(
            {"_id": invitation_id},
            {"$set": {"status": "EXPIRED", "updatedAt": now}},
        )

    def mark_invitation_used(self, invitation_id: ObjectId) -> None:
        now = datetime.now(timezone.utc)
        self.db.staff_invitations.update_one(
            {"_id": invitation_id},
            {"$set": {"status": "USED", "usedAt": now, "updatedAt": now}},
        )

    def mark_staff_registered(
        self, *, gym_id: ObjectId, staff_record_id: ObjectId, user_id: ObjectId
    ) -> None:
        now = datetime.now(timezone.utc)
        self.db.staff.update_one(
            {"_id": staff_record_id, "gymId": gym_id},
            {
                "$set": {
                    "userId": user_id,
                    "registrationStatus": "ACTIVE",
                    "isActive": True,
                    "registeredAt": now,
                    "updatedAt": now,
                }
            },
        )

    def update_staff_details(
        self,
        *,
        gym_id: ObjectId,
        staff_record_id: ObjectId,
        updates: Dict[str, Any],
        linked_user_id: Optional[ObjectId],
    ) -> Optional[Dict[str, Any]]:
        now = datetime.now(timezone.utc)
        self.db.staff.update_one(
            {"_id": staff_record_id, "gymId": gym_id},
            {"$set": {**updates, "updatedAt": now}},
        )
        if linked_user_id is not None:
            user_updates: Dict[str, Any] = {"updatedAt": now}
            if "fullName" in updates:
                user_updates["name"] = updates["fullName"]
            if "email" in updates:
                user_updates["email"] = updates["email"]
            if "phone" in updates:
                user_updates["phone"] = updates["phone"]
            if "designation" in updates:
                user_updates["designation"] = updates["designation"]
            if "profilePhotoUrl" in updates:
                user_updates["profilePhotoUrl"] = updates["profilePhotoUrl"]
            self.db.users.update_one(
                {"_id": linked_user_id, "gymId": gym_id},
                {"$set": user_updates},
            )
        return self.db.staff.find_one({"_id": staff_record_id, "gymId": gym_id})

    def update_staff_permissions(
        self,
        *,
        gym_id: ObjectId,
        staff_record_id: ObjectId,
        permissions: List[str],
        linked_user_id: Optional[ObjectId],
    ) -> Optional[Dict[str, Any]]:
        now = datetime.now(timezone.utc)
        self.db.staff.update_one(
            {"_id": staff_record_id, "gymId": gym_id},
            {"$set": {"permissions": permissions, "updatedAt": now}},
        )
        if linked_user_id is not None:
            self.db.users.update_one(
                {"_id": linked_user_id, "gymId": gym_id},
                {"$set": {"permissions": permissions, "updatedAt": now}},
            )
        return self.db.staff.find_one({"_id": staff_record_id, "gymId": gym_id})

    def update_staff_active_status(
        self,
        *,
        gym_id: ObjectId,
        staff_record_id: ObjectId,
        is_active: bool,
        linked_user_id: Optional[ObjectId],
    ) -> Optional[Dict[str, Any]]:
        now = datetime.now(timezone.utc)
        self.db.staff.update_one(
            {"_id": staff_record_id, "gymId": gym_id},
            {"$set": {"isActive": is_active, "updatedAt": now}},
        )
        if linked_user_id is not None:
            update_doc: Dict[str, Any] = {
                "$set": {"isActive": is_active, "updatedAt": now},
            }
            if not is_active:
                update_doc["$inc"] = {"tokenVersion": 1}
            self.db.users.update_one(
                {"_id": linked_user_id, "gymId": gym_id},
                update_doc,
            )
        return self.db.staff.find_one({"_id": staff_record_id, "gymId": gym_id})

    def revoke_invitation(self, *, gym_id: ObjectId, staff_record_id: ObjectId) -> Optional[Dict[str, Any]]:
        now = datetime.now(timezone.utc)
        self.db.staff_invitations.update_many(
            {"gymId": gym_id, "staffRecordId": staff_record_id, "status": "PENDING"},
            {"$set": {"status": "REVOKED", "revokedAt": now, "updatedAt": now}},
        )
        self.db.staff.update_one(
            {"_id": staff_record_id, "gymId": gym_id},
            {"$set": {"registrationStatus": "REVOKED", "isActive": False, "updatedAt": now}},
        )
        return self.db.staff.find_one({"_id": staff_record_id, "gymId": gym_id})

    def reset_staff_access(
        self,
        *,
        gym_id: ObjectId,
        staff_record_id: ObjectId,
        linked_user_id: Optional[ObjectId],
    ) -> Optional[Dict[str, Any]]:
        now = datetime.now(timezone.utc)
        self.db.staff.update_one(
            {"_id": staff_record_id, "gymId": gym_id},
            {
                "$set": {
                    "registrationStatus": "PENDING_REGISTRATION",
                    "isActive": False,
                    "updatedAt": now,
                }
            },
        )
        if linked_user_id is not None:
            self.db.users.update_one(
                {"_id": linked_user_id, "gymId": gym_id},
                {
                    "$set": {"isActive": False, "updatedAt": now},
                    "$inc": {"tokenVersion": 1},
                },
            )
        return self.db.staff.find_one({"_id": staff_record_id, "gymId": gym_id})
