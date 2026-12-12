from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from bson import ObjectId
from bson.errors import InvalidId
from pymongo.database import Database


class AuthRepository:
    """Data-access layer for gyms and users with gymId isolation."""

    def __init__(self, db: Database) -> None:
        self.db = db

    @staticmethod
    def _to_object_id(value: str) -> Optional[ObjectId]:
        try:
            return ObjectId(value)
        except (InvalidId, TypeError):
            return None

    def find_user_by_email(self, email: str) -> Optional[Dict[str, Any]]:
        return self.db.users.find_one({"email": email.strip().lower()})

    def find_user_by_id(self, user_id: str) -> Optional[Dict[str, Any]]:
        oid = self._to_object_id(user_id)
        if oid is None:
            return None
        return self.db.users.find_one({"_id": oid})

    def find_gym_by_id(self, gym_id: Any) -> Optional[Dict[str, Any]]:
        oid = gym_id if isinstance(gym_id, ObjectId) else self._to_object_id(str(gym_id))
        if oid is None:
            return None
        return self.db.gyms.find_one({"_id": oid})

    def create_gym_and_owner(
        self,
        *,
        gym_name: str,
        owner_name: str,
        email: str,
        password_hash: str,
    ) -> tuple[Dict[str, Any], Dict[str, Any]]:
        now = datetime.now(timezone.utc)
        gym_doc: Dict[str, Any] = {
            "_id": ObjectId(),
            "name": gym_name,
            "phone": "",
            "email": email,
            "address": "",
            "timezone": "Asia/Kolkata",
            "currency": "INR",
            "status": "ACTIVE",
            "settings": {
                "reminders": {
                    "welcomeEnabled": True,
                    "renewalEnabled": True,
                    "expiry7DayEnabled": True,
                    "expiry2DayEnabled": True,
                    "expiryDayEnabled": True,
                    "expiredEnabled": True,
                    "pendingFeeEnabled": True,
                    "pendingFeeIntervalDays": 7,
                    "sendHourLocal": 9,
                },
                "pushAlertsEnabled": False,
            },
            "createdAt": now,
            "updatedAt": now,
        }
        self.db.gyms.insert_one(gym_doc)

        user_doc: Dict[str, Any] = {
            "_id": ObjectId(),
            "gymId": gym_doc["_id"],
            "staffRecordId": None,
            "staffId": None,
            "name": owner_name,
            "email": email,
            "phone": None,
            "designation": "Gym Owner",
            "passwordHash": password_hash,
            "role": "OWNER",
            "permissions": [],
            "isActive": True,
            "tokenVersion": 0,
            "profilePhotoUrl": None,
            "lastLoginAt": now,
            "createdAt": now,
            "updatedAt": now,
        }
        try:
            self.db.users.insert_one(user_doc)
        except Exception:
            self.db.gyms.delete_one({"_id": gym_doc["_id"]})
            raise

        return user_doc, gym_doc

    def create_or_activate_staff_user(
        self,
        *,
        gym_id: ObjectId,
        staff_record_id: ObjectId,
        staff_id: str,
        name: str,
        email: str,
        phone: str,
        designation: str,
        password_hash: str,
        permissions: List[str],
        existing_user_id: Optional[ObjectId] = None,
    ) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        if existing_user_id is not None:
            self.db.users.update_one(
                {"_id": existing_user_id, "gymId": gym_id},
                {
                    "$set": {
                        "name": name,
                        "email": email,
                        "phone": phone,
                        "designation": designation,
                        "passwordHash": password_hash,
                        "permissions": permissions,
                        "isActive": True,
                        "lastLoginAt": now,
                        "updatedAt": now,
                    },
                    "$inc": {"tokenVersion": 1},
                },
            )
            updated = self.db.users.find_one({"_id": existing_user_id, "gymId": gym_id})
            assert updated is not None
            return updated

        user_doc: Dict[str, Any] = {
            "_id": ObjectId(),
            "gymId": gym_id,
            "staffRecordId": staff_record_id,
            "staffId": staff_id,
            "name": name,
            "email": email,
            "phone": phone,
            "designation": designation,
            "passwordHash": password_hash,
            "role": "STAFF",
            "permissions": permissions,
            "isActive": True,
            "tokenVersion": 0,
            "profilePhotoUrl": None,
            "lastLoginAt": now,
            "createdAt": now,
            "updatedAt": now,
        }
        self.db.users.insert_one(user_doc)
        return user_doc

    def update_last_login(self, user_id: ObjectId) -> None:
        now = datetime.now(timezone.utc)
        self.db.users.update_one(
            {"_id": user_id},
            {"$set": {"lastLoginAt": now, "updatedAt": now}},
        )

    def increment_token_version(self, user_id: str) -> None:
        oid = self._to_object_id(user_id)
        if oid is None:
            return
        now = datetime.now(timezone.utc)
        self.db.users.update_one(
            {"_id": oid},
            {"$inc": {"tokenVersion": 1}, "$set": {"updatedAt": now}},
        )
