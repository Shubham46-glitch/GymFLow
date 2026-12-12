from typing import Optional
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database
from pymongo.errors import PyMongoError
from app.core.config import get_settings

_client: Optional[MongoClient] = None
_indexes_initialized: bool = False


class DatabaseNotConfiguredError(RuntimeError):
    """Raised when MONGODB_URI is missing."""


def get_mongo_client() -> Optional[MongoClient]:
    """Return a lazily initialized PyMongo client if MONGODB_URI is configured."""
    global _client
    settings = get_settings()
    if not settings.mongodb_uri:
        return None
    if _client is None:
        _client = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=5000)
    return _client


def get_database() -> Database:
    """Return the configured MongoDB database and ensure indexes once."""
    global _indexes_initialized
    client = get_mongo_client()
    if client is None:
        raise DatabaseNotConfiguredError(
            "Database connection is not configured. Set MONGODB_URI in backend/.env."
        )
    settings = get_settings()
    db = client[settings.mongodb_db_name]
    if not _indexes_initialized:
        try:
            ensure_indexes(db)
            _indexes_initialized = True
        except PyMongoError:
            # Allow caller to handle connection/auth errors cleanly
            raise
    return db


def ensure_indexes(db: Database) -> None:
    """Create core gymId-scoped indexes and uniqueness constraints."""
    db.gyms.create_index([("status", ASCENDING)])

    db.users.create_index([("email", ASCENDING)], unique=True)
    db.users.create_index([("gymId", ASCENDING), ("role", ASCENDING), ("isActive", ASCENDING)])

    db.staff.create_index([("gymId", ASCENDING), ("staffId", ASCENDING)], unique=True)
    db.staff.create_index([("gymId", ASCENDING), ("email", ASCENDING)], unique=True)
    db.staff.create_index([("staffId", ASCENDING)])

    db.staff_invitations.create_index([("gymId", ASCENDING), ("staffRecordId", ASCENDING), ("createdAt", DESCENDING)])
    db.staff_invitations.create_index([("staffId", ASCENDING), ("email", ASCENDING), ("status", ASCENDING)])

    db.members.create_index([("gymId", ASCENDING), ("phone", ASCENDING)], unique=True)
    db.members.create_index([("gymId", ASCENDING), ("memberCode", ASCENDING)], unique=True)
    db.members.create_index([("gymId", ASCENDING), ("status", ASCENDING), ("fullName", ASCENDING)])

    db.membership_plans.create_index([("gymId", ASCENDING), ("name", ASCENDING)], unique=True)

    db.memberships.create_index([("gymId", ASCENDING), ("memberId", ASCENDING), ("startDate", DESCENDING)])
    db.memberships.create_index([("gymId", ASCENDING), ("status", ASCENDING), ("endDate", ASCENDING)])
    db.memberships.create_index([("gymId", ASCENDING), ("remainingBalance", ASCENDING), ("status", ASCENDING)])

    db.payments.create_index([("gymId", ASCENDING), ("paymentDate", DESCENDING)])
    db.payments.create_index([("gymId", ASCENDING), ("membershipId", ASCENDING), ("createdAt", ASCENDING)])
    db.payments.create_index([("gymId", ASCENDING), ("transactionId", ASCENDING)], unique=True)
    db.payments.create_index([("gymId", ASCENDING), ("receiptNumber", ASCENDING)], unique=True)
    db.payments.create_index(
        [("gymId", ASCENDING), ("idempotencyKey", ASCENDING)],
        unique=True,
        partialFilterExpression={"idempotencyKey": {"$type": "string"}},
    )

    db.notification_logs.create_index([("gymId", ASCENDING), ("dedupeKey", ASCENDING)], unique=True)
    db.notification_logs.create_index([("status", ASCENDING), ("nextRetryAt", ASCENDING)])

    db.audit_logs.create_index([("gymId", ASCENDING), ("createdAt", DESCENDING)])

    db.staff_tasks.create_index([("gymId", ASCENDING), ("assignedStaffRecordId", ASCENDING), ("dueDate", ASCENDING)])
    db.staff_tasks.create_index([("gymId", ASCENDING), ("status", ASCENDING), ("dueDate", ASCENDING)])

    db.staff_salary_configs.create_index([("gymId", ASCENDING), ("staffRecordId", ASCENDING), ("salaryMonth", ASCENDING)], unique=True)
    db.staff_salary_payments.create_index([("gymId", ASCENDING), ("staffRecordId", ASCENDING), ("salaryMonth", ASCENDING), ("createdAt", DESCENDING)])
    db.staff_salary_payments.create_index([("gymId", ASCENDING), ("paymentId", ASCENDING)], unique=True)

    db.staff_activity_logs.create_index([("gymId", ASCENDING), ("staffRecordId", ASCENDING), ("createdAt", DESCENDING)])
    db.staff_activity_logs.create_index([("gymId", ASCENDING), ("actionType", ASCENDING), ("createdAt", DESCENDING)])


def close_mongo_client() -> None:
    global _client, _indexes_initialized
    if _client is not None:
        _client.close()
        _client = None
    _indexes_initialized = False
