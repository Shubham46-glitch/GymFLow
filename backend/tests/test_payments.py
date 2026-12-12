from datetime import datetime, timedelta, timezone
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional
from bson import ObjectId
from fastapi.testclient import TestClient
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.db.mongo import get_database  # noqa: E402
from app.main import create_app  # noqa: E402


class FakeCursor:
    def __init__(self, docs: List[Dict[str, Any]]) -> None:
        self._docs = docs

    def sort(self, field: str, direction: int = 1) -> "FakeCursor":
        reverse = direction < 0
        self._docs.sort(
            key=lambda d: d.get(field) or datetime.min.replace(tzinfo=timezone.utc),
            reverse=reverse,
        )
        return self

    def __iter__(self):
        return iter(self._docs)


class FakeCollection:
    def __init__(self, unique_specs: Optional[List[Any]] = None) -> None:
        self.docs: List[Dict[str, Any]] = []
        self.unique_specs = unique_specs or []

    def _matches(self, doc: Dict[str, Any], filt: Dict[str, Any]) -> bool:
        for key, val in filt.items():
            actual = doc.get(key)
            if isinstance(val, dict):
                if "$ne" in val and actual == val["$ne"]:
                    return False
                if "$gte" in val and (actual is None or actual < val["$gte"]):
                    return False
            elif actual != val:
                return False
        return True

    def find_one(self, filt: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        for doc in self.docs:
            if self._matches(doc, filt):
                return dict(doc)
        return None

    def find(self, filt: Dict[str, Any]) -> FakeCursor:
        return FakeCursor([dict(d) for d in self.docs if self._matches(d, filt)])

    def insert_one(self, doc: Dict[str, Any]):
        for spec in self.unique_specs:
            fields = (spec,) if isinstance(spec, str) else tuple(spec)
            vals = tuple(doc.get(f) for f in fields)
            if all(v is not None for v in vals):
                for existing in self.docs:
                    if tuple(existing.get(f) for f in fields) == vals:
                        raise DuplicateKeyError(f"Duplicate key on {fields}")
        stored = dict(doc)
        stored.setdefault("_id", ObjectId())
        self.docs.append(stored)
        return type("InsertResult", (), {"inserted_id": stored["_id"]})()

    def _apply_update(self, doc: Dict[str, Any], update: Dict[str, Any]) -> None:
        if "$inc" in update:
            for key, delta in update["$inc"].items():
                doc[key] = int(doc.get(key, 0)) + int(delta)
        if "$set" in update:
            doc.update(update["$set"])

    def update_one(self, filt: Dict[str, Any], update: Dict[str, Any]) -> None:
        for doc in self.docs:
            if self._matches(doc, filt):
                self._apply_update(doc, update)
                return

    def update_many(self, filt: Dict[str, Any], update: Dict[str, Any]) -> None:
        for doc in self.docs:
            if self._matches(doc, filt):
                self._apply_update(doc, update)

    def delete_many(self, filt: Dict[str, Any]):
        before = len(self.docs)
        self.docs = [d for d in self.docs if not self._matches(d, filt)]
        deleted = before - len(self.docs)
        return type("DeleteResult", (), {"deleted_count": deleted})()

    def find_one_and_update(
        self,
        filt: Dict[str, Any],
        update: Dict[str, Any],
        return_document=ReturnDocument.BEFORE,
    ) -> Optional[Dict[str, Any]]:
        for doc in self.docs:
            if self._matches(doc, filt):
                before = dict(doc)
                self._apply_update(doc, update)
                return dict(doc) if return_document == ReturnDocument.AFTER else before
        return None


class FakeDatabase:
    def __init__(self) -> None:
        self.gyms = FakeCollection()
        self.users = FakeCollection(unique_specs=["email"])
        self.staff = FakeCollection(unique_specs=[("gymId", "staffId"), ("gymId", "email")])
        self.staff_invitations = FakeCollection()
        self.membership_plans = FakeCollection(unique_specs=[("gymId", "name")])
        self.members = FakeCollection(unique_specs=[("gymId", "phone"), ("gymId", "memberCode")])
        self.memberships = FakeCollection()
        self.payments = FakeCollection(
            unique_specs=[("gymId", "transactionId"), ("gymId", "receiptNumber"), ("gymId", "idempotencyKey")]
        )
        self.audit_logs = FakeCollection()


@pytest.fixture()
def pay_env(monkeypatch):
    otps: List[str] = []

    def fake_send_email(to_email: str, subject: str, html_body: str) -> bool:
        m = re.search(r"Verification OTP:</strong>\s*(\d{6})", html_body)
        if m:
            otps.append(m.group(1))
        return True

    monkeypatch.setattr("app.services.staff_service.send_email", fake_send_email)

    fake_db = FakeDatabase()
    app = create_app()
    app.dependency_overrides[get_database] = lambda: fake_db
    with TestClient(app) as client:
        yield client, fake_db, otps
    app.dependency_overrides.clear()


def test_complete_payment_installments_receipts_and_rbac_workflow(pay_env):
    client, _, otps = pay_env
    today_iso = datetime.now(timezone.utc).date().isoformat()
    yesterday_iso = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()

    # Register Owner
    owner_res = client.post(
        "/api/v1/auth/register",
        json={
            "gymName": "Apex Fitness",
            "ownerName": "Rahul Owner",
            "email": "owner@apex.in",
            "password": "OwnerPass123",
        },
    )
    assert owner_res.status_code == 201

    # 1. Create a ₹4,000 membership plan + create a member enrolled in that plan
    plan_res = client.post(
        "/api/v1/plans",
        json={
            "name": "Quarterly Value 4K",
            "planType": "QUARTERLY",
            "tierLabel": "Pro",
            "durationValue": 3,
            "durationUnit": "MONTHS",
            "price": 400000,
            "description": "₹4,000 test plan",
        },
    )
    assert plan_res.status_code == 201
    plan_id = plan_res.json()["data"]["id"]

    member_res = client.post(
        "/api/v1/members",
        json={
            "fullName": "Aarav Kulkarni",
            "phone": "+919800011223",
            "email": "aarav@example.com",
            "joiningDate": today_iso,
            "planId": plan_id,
            "initialPaymentAmount": 0,
        },
    )
    assert member_res.status_code == 201
    member_id = member_res.json()["data"]["member"]["id"]
    membership_id = member_res.json()["data"]["membership"]["id"]
    assert member_res.json()["data"]["membership"]["paymentStatus"] == "PENDING"
    assert member_res.json()["data"]["membership"]["remainingBalance"] == 400000

    # 2 & 3. Record ₹1,500 through UPI -> verify ₹2,500 remains pending (PARTIAL)
    p1 = client.post(
        "/api/v1/payments",
        json={
            "memberId": member_id,
            "membershipId": membership_id,
            "amount": 150000,
            "method": "UPI",
            "paymentDate": today_iso,
            "referenceId": "UTR-1500",
            "notes": "First installment",
            "idempotencyKey": "idem-key-step-1",
        },
    )
    assert p1.status_code == 201
    p1_data = p1.json()["data"]
    assert p1_data["amount"] == 150000
    assert p1_data["previouslyPaid"] == 0
    assert p1_data["remainingBalanceAfter"] == 250000
    assert p1_data["membershipPaymentStatusAfter"] == "PARTIAL"
    assert p1_data["transactionId"].startswith("TXN-")
    assert p1_data["receiptNumber"].startswith("RCP-")

    # Idempotency check: repeating same key returns same transaction without double-charging
    p1_dup = client.post(
        "/api/v1/payments",
        json={
            "memberId": member_id,
            "membershipId": membership_id,
            "amount": 150000,
            "method": "UPI",
            "paymentDate": today_iso,
            "idempotencyKey": "idem-key-step-1",
        },
    )
    assert p1_dup.status_code == 201
    assert p1_dup.json()["data"]["id"] == p1_data["id"]

    # Overpayment validation (> remainingBalance rejected)
    overpay = client.post(
        "/api/v1/payments",
        json={
            "memberId": member_id,
            "membershipId": membership_id,
            "amount": 300000,
            "method": "CASH",
            "paymentDate": today_iso,
        },
    )
    assert overpay.status_code == 400
    assert overpay.json()["error"]["code"] == "EXCEEDS_REMAINING_BALANCE"

    # Invite & register Staff with payments.view + payments.create (NO owner financial privileges)
    staff_rec = client.post(
        "/api/v1/staff",
        json={
            "fullName": "Neha Desk",
            "email": "neha@apex.in",
            "phone": "+919811199988",
            "designation": "Front Desk",
            "permissions": ["dashboard.view", "members.view", "memberships.view", "payments.view", "payments.create"],
        },
    ).json()["data"]
    staff_otp = otps[-1]

    # Switch to Staff session to record installment #2 & #3
    client.cookies.clear()
    reg_staff = client.post(
        "/api/v1/auth/staff/register",
        json={
            "staffId": staff_rec["staffId"],
            "email": "neha@apex.in",
            "otp": staff_otp,
            "password": "StaffPass123",
            "confirmPassword": "StaffPass123",
        },
    )
    assert reg_staff.status_code == 201

    # 10. Verify Staff CANNOT access Owner-only financial stats, audit logs, or reversals
    assert client.get("/api/v1/payments/stats").status_code == 403
    assert client.get("/api/v1/payments/audit-logs").status_code == 403
    assert (
        client.post(
            f"/api/v1/payments/{p1_data['id']}/reverse",
            json={"reason": "Unauthorized staff attempt"},
        ).status_code
        == 403
    )

    # 4 & 5. Staff records ₹1,000 through Cash -> verify ₹1,500 remains
    p2 = client.post(
        "/api/v1/payments",
        json={
            "memberId": member_id,
            "membershipId": membership_id,
            "amount": 100000,
            "method": "CASH",
            "paymentDate": today_iso,
            "notes": "Second cash installment",
        },
    )
    assert p2.status_code == 201
    p2_data = p2.json()["data"]
    assert p2_data["previouslyPaid"] == 150000
    assert p2_data["remainingBalanceAfter"] == 150000
    assert p2_data["membershipPaymentStatusAfter"] == "PARTIAL"
    assert p2_data["recordedByName"] == "Neha Desk"

    # 6 & 7. Record final ₹1,500 -> status becomes PAID
    p3 = client.post(
        "/api/v1/payments",
        json={
            "memberId": member_id,
            "membershipId": membership_id,
            "amount": 150000,
            "method": "BANK_TRANSFER",
            "paymentDate": today_iso,
            "referenceId": "NEFT-FINAL",
        },
    )
    assert p3.status_code == 201
    p3_data = p3.json()["data"]
    assert p3_data["previouslyPaid"] == 250000
    assert p3_data["remainingBalanceAfter"] == 0
    assert p3_data["membershipPaymentStatusAfter"] == "PAID"

    # 8. All three transactions appear in Member Payment History
    history_res = client.get(f"/api/v1/members/{member_id}/payment-history")
    assert history_res.status_code == 200
    history = history_res.json()["data"]
    assert history["totalMembershipFee"] == 400000
    assert history["totalAmountPaid"] == 400000
    assert history["outstandingBalance"] == 0
    assert history["paymentStatus"] == "PAID"
    assert len(history["transactions"]) == 3

    # 9. Staff generates and downloads PDF receipt
    pdf_res = client.get(f"/api/v1/payments/{p3_data['id']}/receipt")
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content.startswith(b"%PDF-")

    # Owner verifies Dashboard Stats, Overdue due date, Inactive member block, and Reversal audit trail
    client.cookies.clear()
    client.post(
        "/api/v1/auth/login",
        json={"email": "owner@apex.in", "password": "OwnerPass123", "role": "OWNER"},
    )
    stats_res = client.get("/api/v1/payments/stats?rangePreset=TODAY")
    assert stats_res.status_code == 200
    stats = stats_res.json()["data"]
    assert stats["totalCollected"] == 400000
    assert stats["totalPendingAmount"] == 0
    assert stats["fullyPaidMembersCount"] == 1
    assert stats["partiallyPaidMembersCount"] == 0
    assert stats["transactionCount"] == 3

    # Inactive member payment blocked
    inactive_m = client.post(
        "/api/v1/members",
        json={
            "fullName": "Paused Member",
            "phone": "+919899988877",
            "joiningDate": yesterday_iso,
            "planId": plan_id,
            "paymentDueDate": yesterday_iso,
            "initialPaymentAmount": 100000,
        },
    ).json()["data"]
    # Past due date membership reports OVERDUE status independently of ACTIVE membership status
    assert inactive_m["membership"]["paymentStatus"] == "OVERDUE"
    assert inactive_m["membership"]["status"] == "ACTIVE"

    client.patch(f"/api/v1/members/{inactive_m['member']['id']}", json={"status": "INACTIVE"})
    blocked_inactive = client.post(
        "/api/v1/payments",
        json={
            "memberId": inactive_m["member"]["id"],
            "membershipId": inactive_m["membership"]["id"],
            "amount": 50000,
            "method": "OTHER",
            "paymentDate": today_iso,
        },
    )
    assert blocked_inactive.status_code == 400
    assert blocked_inactive.json()["error"]["code"] == "MEMBER_INACTIVE"

    # Owner reverses p2 (₹1,000 Cash) -> creates immutable REVERSAL & restores ₹1,000 balance
    rev_res = client.post(
        f"/api/v1/payments/{p2_data['id']}/reverse",
        json={"reason": "Cash drawer mismatch test"},
    )
    assert rev_res.status_code == 200
    assert rev_res.json()["data"]["entryType"] == "REVERSAL"
    assert rev_res.json()["data"]["remainingBalanceAfter"] == 100000
    assert len(client.get("/api/v1/payments/audit-logs").json()["data"]) >= 5


def test_payment_demo_seed_idempotency_and_safe_reset(pay_env):
    client, _, _ = pay_env

    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "gymName": "Demo Verify Gym",
            "ownerName": "Owner Verify",
            "email": "demoowner@verify.in",
            "password": "Password123",
        },
    )
    assert reg_res.status_code == 201
    plans = client.get("/api/v1/plans").json()["data"]
    monthly_plan = next(p for p in plans if p["planType"] == "MONTHLY")

    # Create one REAL member first to verify demo seed & reset never touch real data
    today_iso = datetime.now(timezone.utc).date().isoformat()
    real_created = client.post(
        "/api/v1/members",
        json={
            "fullName": "Real Gym Member",
            "phone": "+919800099900",
            "email": "real.member@verify.in",
            "joiningDate": today_iso,
            "planId": monthly_plan["id"],
            "initialPaymentAmount": 180000,
            "paymentMethod": "CASH",
        },
    )
    assert real_created.status_code == 201

    # Seed demo records first time
    seed1 = client.post("/api/v1/payments/demo-seed")
    assert seed1.status_code == 200
    d1 = seed1.json()["data"]
    assert d1["membersCreated"] == 6
    assert d1["transactionsCreated"] == 9
    assert len(d1["demoMembers"]) == 6

    # Re-run demo seed -> must be idempotent (0 new members, 0 new transactions)
    seed2 = client.post("/api/v1/payments/demo-seed")
    assert seed2.status_code == 200
    d2 = seed2.json()["data"]
    assert d2["membersCreated"] == 0
    assert d2["membersAlreadyExisted"] == 6
    assert d2["transactionsCreated"] == 0
    assert d2["transactionsAlreadyExisted"] == 9

    # Total members = 1 real + 6 demo = 7, all demo members clearly tagged isDemo=True
    all_members = client.get("/api/v1/members").json()["data"]
    assert len(all_members) == 7
    demo_members = [m for m in all_members if m["isDemo"] is True]
    assert len(demo_members) == 6
    assert all(m["demoTag"] == "DEMO" for m in demo_members)

    # Verify stats reflect 1 real (₹1,800 paid) + 6 demo (₹23,500 paid, ₹11,500 pending)
    stats_all = client.get("/api/v1/payments/stats").json()["data"]
    assert stats_all["totalCollected"] == 180000 + 2350000
    assert stats_all["totalPendingAmount"] == 1150000
    assert stats_all["fullyPaidMembersCount"] == 3  # 1 real + Rahul + Arjun
    assert stats_all["partiallyPaidMembersCount"] == 2  # Amit + Sneha
    assert stats_all["pendingMembersCount"] == 1  # Priya
    assert stats_all["overdueMembersCount"] == 1  # Karan
    assert stats_all["transactionCount"] == 10  # 1 real + 9 demo

    # Safe demo-only reset deletes ONLY the 6 demo members & 9 demo payments; real member remains intact
    reset_res = client.delete("/api/v1/payments/demo-seed")
    assert reset_res.status_code == 200
    r_data = reset_res.json()["data"]
    assert r_data["deletedMembers"] == 6
    assert r_data["deletedMemberships"] == 6
    assert r_data["deletedPayments"] == 9

    remaining_members = client.get("/api/v1/members").json()["data"]
    assert len(remaining_members) == 1
    assert remaining_members[0]["fullName"] == "Real Gym Member"
    assert remaining_members[0]["isDemo"] is False

    stats_after = client.get("/api/v1/payments/stats").json()["data"]
    assert stats_after["totalCollected"] == 180000
    assert stats_after["totalPendingAmount"] == 0
    assert stats_after["transactionCount"] == 1
