import calendar
from datetime import datetime, timedelta, timezone
import secrets
from typing import Any, Dict, List, Optional
from bson import ObjectId
from bson.errors import InvalidId
from pymongo import DESCENDING, ReturnDocument
from pymongo.database import Database
from app.schemas.common import DurationUnit, PaymentDirection, PaymentEntryType, PaymentStatus

DEFAULT_PLANS_TEMPLATE: List[Dict[str, Any]] = [
    {
        "name": "Monthly Standard",
        "planType": "MONTHLY",
        "tierLabel": "Basic",
        "durationValue": 1,
        "durationUnit": "MONTHS",
        "price": 180000,
        "description": "Basic access plan covering strength floor, cardio zone, and standard trainer support.",
        "benefits": [
            "Full gym weight floor access",
            "Basic cardio equipment access",
            "General floor trainer guidance",
            "Standard changing room access",
        ],
        "coverImageUrl": "/images/plan-monthly.jpg",
    },
    {
        "name": "Quarterly Pro",
        "planType": "QUARTERLY",
        "tierLabel": "Pro",
        "durationValue": 3,
        "durationUnit": "MONTHS",
        "price": 450000,
        "description": "3-month transformation plan adding day lockers, shower access, and workout routine setup.",
        "benefits": [
            "Full strength & cardio floor access",
            "Day locker & shower facility access",
            "Initial workout routine & diet orientation",
            "Bi-weekly floor trainer progress check",
        ],
        "coverImageUrl": "/images/plan-quarterly.jpg",
    },
    {
        "name": "Half-Yearly Core",
        "planType": "SIX_MONTH",
        "tierLabel": "Core",
        "durationValue": 6,
        "durationUnit": "MONTHS",
        "price": 820000,
        "description": "6-month unlimited training plan with dedicated locker, shower, group classes, and assessments.",
        "benefits": [
            "Unlimited strength, cardio & functional zones",
            "Dedicated locker & hot shower facility",
            "Group conditioning & mobility classes",
            "Monthly body composition check & diet guidance",
        ],
        "coverImageUrl": "/images/plan-sixmonth.jpg",
    },
    {
        "name": "Annual Elite",
        "planType": "YEARLY",
        "tierLabel": "All-Inclusive Elite",
        "durationValue": 12,
        "durationUnit": "MONTHS",
        "price": 1440000,
        "description": "All-inclusive annual membership with every gym benefit: locker, shower, cardio, PT kickoff & freeze days.",
        "benefits": [
            "All gym benefits included across every training zone",
            "Full cardio, strength & functional conditioning floor",
            "Personal locker, towel & hot shower access",
            "Monthly InBody scan & custom nutrition review",
            "1-on-1 trainer kickoff session + membership freeze flexibility",
        ],
        "coverImageUrl": "/images/plan-yearly.jpg",
    },
]


def today_utc_iso() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def add_duration_iso(start_date_iso: str, value: int, unit: DurationUnit) -> str:
    start = datetime.strptime(start_date_iso, "%Y-%m-%d").date()
    if unit == DurationUnit.DAYS:
        end = start + timedelta(days=max(1, value) - 1)
        return end.isoformat()

    total_months = (start.month - 1) + value
    target_year = start.year + total_months // 12
    target_month = (total_months % 12) + 1
    max_day = calendar.monthrange(target_year, target_month)[1]
    clamped_day = min(start.day, max_day)
    target = datetime(target_year, target_month, clamped_day).date() - timedelta(days=1)
    return target.isoformat()


def add_days_iso(date_iso: str, days: int) -> str:
    base = datetime.strptime(date_iso, "%Y-%m-%d").date()
    return (base + timedelta(days=days)).isoformat()


def derive_payment_status(
    total_fee: int,
    amount_paid: int,
    payment_due_date: str | None = None,
    today_iso: str | None = None,
) -> PaymentStatus:
    """Derive payment status cleanly from actual paid totals and due date."""
    if total_fee <= 0 or amount_paid >= total_fee:
        return PaymentStatus.PAID
    ref_today = today_iso or today_utc_iso()
    if payment_due_date and ref_today > payment_due_date:
        return PaymentStatus.OVERDUE
    if amount_paid > 0:
        return PaymentStatus.PARTIAL
    return PaymentStatus.PENDING


def _random_code(prefix: str) -> str:
    day = datetime.now(timezone.utc).strftime("%Y%m%d")
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    suffix = "".join(secrets.choice(alphabet) for _ in range(6))
    return f"{prefix}-{day}-{suffix}"


class GymOpsRepository:
    """gymId-isolated MongoDB persistence for plans, members, memberships, payments, and audit logs."""

    def __init__(self, db: Database) -> None:
        self.db = db

    @staticmethod
    def to_object_id(value: Any) -> Optional[ObjectId]:
        if isinstance(value, ObjectId):
            return value
        try:
            return ObjectId(str(value))
        except (InvalidId, TypeError):
            return None

    # ---- Plans ----
    def ensure_default_plans(self, gym_id: ObjectId) -> None:
        existing = list(self.db.membership_plans.find({"gymId": gym_id}))
        if existing:
            return
        now = datetime.now(timezone.utc)
        for tpl in DEFAULT_PLANS_TEMPLATE:
            doc = {
                "_id": ObjectId(),
                "gymId": gym_id,
                **tpl,
                "isActive": True,
                "createdAt": now,
                "updatedAt": now,
            }
            self.db.membership_plans.insert_one(doc)

    def list_plans(self, gym_id: ObjectId) -> List[Dict[str, Any]]:
        self.ensure_default_plans(gym_id)
        return list(self.db.membership_plans.find({"gymId": gym_id}))

    def find_plan(self, gym_id: ObjectId, plan_id: str) -> Optional[Dict[str, Any]]:
        oid = self.to_object_id(plan_id)
        if oid is None:
            return None
        return self.db.membership_plans.find_one({"_id": oid, "gymId": gym_id})

    def create_plan(self, gym_id: ObjectId, payload: Dict[str, Any]) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        doc = {
            "_id": ObjectId(),
            "gymId": gym_id,
            **payload,
            "isActive": True,
            "createdAt": now,
            "updatedAt": now,
        }
        self.db.membership_plans.insert_one(doc)
        return doc

    def toggle_plan_active(self, gym_id: ObjectId, plan_id: str) -> Optional[Dict[str, Any]]:
        plan = self.find_plan(gym_id, plan_id)
        if plan is None:
            return None
        next_active = not bool(plan.get("isActive", True))
        self.db.membership_plans.update_one(
            {"_id": plan["_id"], "gymId": gym_id},
            {"$set": {"isActive": next_active, "updatedAt": datetime.now(timezone.utc)}},
        )
        return self.find_plan(gym_id, str(plan["_id"]))

    # ---- Members ----
    def next_member_code(self, gym_id: ObjectId) -> str:
        existing = list(self.db.members.find({"gymId": gym_id}))
        seq = len(existing) + 1
        while True:
            candidate = f"GF-{seq:04d}"
            if self.db.members.find_one({"gymId": gym_id, "memberCode": candidate}) is None:
                return candidate
            seq += 1

    def list_members(self, gym_id: ObjectId) -> List[Dict[str, Any]]:
        return list(self.db.members.find({"gymId": gym_id}).sort("createdAt", DESCENDING))

    def find_member(self, gym_id: ObjectId, member_id: str) -> Optional[Dict[str, Any]]:
        oid = self.to_object_id(member_id)
        if oid is None:
            return None
        return self.db.members.find_one({"_id": oid, "gymId": gym_id})

    def create_member(self, gym_id: ObjectId, data: Dict[str, Any]) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        doc = {
            "_id": ObjectId(),
            "gymId": gym_id,
            "memberCode": self.next_member_code(gym_id),
            **data,
            "status": "ACTIVE",
            "createdAt": now,
            "updatedAt": now,
        }
        self.db.members.insert_one(doc)
        return doc

    def update_member(self, gym_id: ObjectId, member_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        oid = self.to_object_id(member_id)
        if oid is None:
            return None
        updates["updatedAt"] = datetime.now(timezone.utc)
        self.db.members.update_one({"_id": oid, "gymId": gym_id}, {"$set": updates})
        return self.find_member(gym_id, str(oid))

    # ---- Memberships ----
    def list_memberships(self, gym_id: ObjectId, member_id: str | None = None) -> List[Dict[str, Any]]:
        filt: Dict[str, Any] = {"gymId": gym_id}
        if member_id:
            m_oid = self.to_object_id(member_id)
            if m_oid is None:
                return []
            filt["memberId"] = m_oid
        return list(self.db.memberships.find(filt).sort("createdAt", DESCENDING))

    def find_membership(self, gym_id: ObjectId, membership_id: str) -> Optional[Dict[str, Any]]:
        oid = self.to_object_id(membership_id)
        if oid is None:
            return None
        return self.db.memberships.find_one({"_id": oid, "gymId": gym_id})

    def create_membership(self, gym_id: ObjectId, doc_fields: Dict[str, Any]) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        doc = {
            "_id": ObjectId(),
            "gymId": gym_id,
            **doc_fields,
            "createdAt": now,
            "updatedAt": now,
        }
        self.db.memberships.insert_one(doc)
        return doc

    def update_membership(self, gym_id: ObjectId, membership_id: ObjectId, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        updates["updatedAt"] = datetime.now(timezone.utc)
        self.db.memberships.update_one({"_id": membership_id, "gymId": gym_id}, {"$set": updates})
        return self.find_membership(gym_id, str(membership_id))

    # ---- Payments & Audit ----
    def find_payment_by_idempotency_key(self, gym_id: ObjectId, key: str) -> Optional[Dict[str, Any]]:
        return self.db.payments.find_one({"gymId": gym_id, "idempotencyKey": key})

    def find_payment(self, gym_id: ObjectId, payment_id: str) -> Optional[Dict[str, Any]]:
        oid = self.to_object_id(payment_id)
        if oid is not None:
            found = self.db.payments.find_one({"_id": oid, "gymId": gym_id})
            if found:
                return found
        return self.db.payments.find_one({"gymId": gym_id, "transactionId": payment_id})

    def list_payments(
        self,
        gym_id: ObjectId,
        *,
        member_id: str | None = None,
        membership_id: str | None = None,
        sort_asc: bool = False,
    ) -> List[Dict[str, Any]]:
        filt: Dict[str, Any] = {"gymId": gym_id}
        if member_id:
            m_oid = self.to_object_id(member_id)
            if m_oid is None:
                return []
            filt["memberId"] = m_oid
        if membership_id:
            ms_oid = self.to_object_id(membership_id)
            if ms_oid is None:
                return []
            filt["membershipId"] = ms_oid
        direction = 1 if sort_asc else -1
        return list(self.db.payments.find(filt).sort("createdAt", direction))

    def generate_unique_txn_and_receipt(self, gym_id: ObjectId) -> tuple[str, str]:
        for _ in range(15):
            txn_id = _random_code("TXN")
            rcp_id = _random_code("RCP")
            if (
                self.db.payments.find_one({"gymId": gym_id, "transactionId": txn_id}) is None
                and self.db.payments.find_one({"gymId": gym_id, "receiptNumber": rcp_id}) is None
            ):
                return txn_id, rcp_id
        raise RuntimeError("Failed to generate unique transaction/receipt identifiers.")

    def atomic_apply_payment_to_membership(
        self,
        *,
        gym_id: ObjectId,
        membership_id: ObjectId,
        amount: int,
    ) -> Optional[Dict[str, Any]]:
        """Atomically deduct remainingBalance and add amountPaid only if remainingBalance >= amount."""
        now = datetime.now(timezone.utc)
        before_doc = self.db.memberships.find_one_and_update(
            {
                "_id": membership_id,
                "gymId": gym_id,
                "status": {"$ne": "CANCELLED"},
                "remainingBalance": {"$gte": amount},
            },
            {
                "$inc": {"amountPaid": amount, "remainingBalance": -amount},
                "$set": {"updatedAt": now},
            },
            return_document=ReturnDocument.BEFORE,
        )
        if before_doc is None:
            return None

        new_paid = int(before_doc["amountPaid"]) + amount
        total_fee = int(before_doc["totalFee"])
        new_status = derive_payment_status(
            total_fee,
            new_paid,
            before_doc.get("paymentDueDate"),
        )
        self.db.memberships.update_one(
            {"_id": membership_id, "gymId": gym_id},
            {"$set": {"storedPaymentStatus": new_status.value}},
        )
        return before_doc

    def atomic_mark_payment_reversed_and_restore_balance(
        self,
        *,
        gym_id: ObjectId,
        payment_oid: ObjectId,
        reason: str,
    ) -> Optional[Dict[str, Any]]:
        """Atomically mark original PAYMENT reversed once and restore membership balance."""
        now = datetime.now(timezone.utc)
        original = self.db.payments.find_one_and_update(
            {
                "_id": payment_oid,
                "gymId": gym_id,
                "entryType": PaymentEntryType.PAYMENT.value,
                "isReversed": False,
            },
            {
                "$set": {
                    "isReversed": True,
                    "reversalReason": reason,
                    "updatedAt": now,
                }
            },
            return_document=ReturnDocument.BEFORE,
        )
        if original is None:
            return None

        ms_oid = original["membershipId"]
        amt = int(original["amount"])
        updated_ms = self.db.memberships.find_one_and_update(
            {"_id": ms_oid, "gymId": gym_id},
            {
                "$inc": {"amountPaid": -amt, "remainingBalance": amt},
                "$set": {"updatedAt": now},
            },
            return_document=ReturnDocument.AFTER,
        )
        if updated_ms is not None:
            restored_paid = max(0, int(updated_ms["amountPaid"]))
            total_fee = int(updated_ms["totalFee"])
            restored_remaining = max(0, total_fee - restored_paid)
            next_status = derive_payment_status(
                total_fee,
                restored_paid,
                updated_ms.get("paymentDueDate"),
            )
            self.db.memberships.update_one(
                {"_id": ms_oid, "gymId": gym_id},
                {
                    "$set": {
                        "amountPaid": restored_paid,
                        "remainingBalance": restored_remaining,
                        "storedPaymentStatus": next_status.value,
                    }
                },
            )
        return original

    def insert_payment_and_audit(
        self,
        *,
        payment_doc: Dict[str, Any],
        audit_doc: Dict[str, Any],
    ) -> Dict[str, Any]:
        self.db.payments.insert_one(payment_doc)
        self.db.audit_logs.insert_one(audit_doc)
        return payment_doc

    def list_audit_logs(self, gym_id: ObjectId, limit: int = 100) -> List[Dict[str, Any]]:
        cursor = self.db.audit_logs.find({"gymId": gym_id}).sort("createdAt", DESCENDING)
        docs = list(cursor)
        return docs[:limit]
