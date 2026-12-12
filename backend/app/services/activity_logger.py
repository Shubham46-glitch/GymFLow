from datetime import datetime, timezone
from typing import Any, Dict, Optional
from bson import ObjectId
from pymongo.database import Database


def log_staff_activity(
    db: Database,
    *,
    gym_id: ObjectId,
    actor_user_id: str,
    actor_name: str,
    actor_role: str,
    action_type: str,
    description: str,
    entity_type: Optional[str] = None,
    entity_id: Optional[str] = None,
    staff_record_id: Optional[ObjectId] = None,
    staff_code: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
) -> None:
    """Append an immutable staff/owner operational activity entry to staff_activity_logs."""
    coll = getattr(db, "staff_activity_logs", None)
    if coll is None:
        return

    try:
        actor_oid = ObjectId(actor_user_id)
    except Exception:
        actor_oid = actor_user_id

    resolved_staff_oid = staff_record_id
    resolved_staff_code = staff_code
    if resolved_staff_oid is None and actor_role == "STAFF" and isinstance(actor_oid, ObjectId):
        staff_doc = db.staff.find_one({"gymId": gym_id, "userId": actor_oid})
        if staff_doc is not None:
            resolved_staff_oid = staff_doc["_id"]
            resolved_staff_code = staff_doc.get("staffId")

    coll.insert_one(
        {
            "_id": ObjectId(),
            "gymId": gym_id,
            "staffRecordId": resolved_staff_oid,
            "staffId": resolved_staff_code,
            "actorUserId": actor_oid,
            "actorName": actor_name,
            "actorRole": actor_role,
            "actionType": action_type,
            "description": description,
            "entityType": entity_type,
            "entityId": entity_id,
            "details": details or {},
            "createdAt": datetime.now(timezone.utc),
        }
    )
