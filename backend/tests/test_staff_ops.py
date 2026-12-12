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

    def delete_one(self, filt: Dict[str, Any]):
        for i, doc in enumerate(self.docs):
            if self._matches(doc, filt):
                self.docs.pop(i)
                return type("DeleteResult", (), {"deleted_count": 1})()
        return type("DeleteResult", (), {"deleted_count": 0})()

    def delete_many(self, filt: Dict[str, Any]):
        before = len(self.docs)
        self.docs = [d for d in self.docs if not self._matches(d, filt)]
        return type("DeleteResult", (), {"deleted_count": before - len(self.docs)})()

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


class StaffOpsDatabase:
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
        self.staff_tasks = FakeCollection()
        self.staff_salary_configs = FakeCollection(unique_specs=[("gymId", "staffRecordId", "salaryMonth")])
        self.staff_salary_payments = FakeCollection(unique_specs=[("gymId", "paymentId")])
        self.staff_activity_logs = FakeCollection()


@pytest.fixture()
def staff_ops_env(monkeypatch):
    otps: List[str] = []

    def fake_send_email(to_email: str, subject: str, html_body: str) -> bool:
        m = re.search(r"Verification OTP:</strong>\s*(\d{6})", html_body)
        if m:
            otps.append(m.group(1))
        return True

    monkeypatch.setattr("app.services.staff_service.send_email", fake_send_email)
    monkeypatch.setattr("app.routers.notifications.send_email", fake_send_email)

    fake_db = StaffOpsDatabase()
    app = create_app()
    app.dependency_overrides[get_database] = lambda: fake_db
    with TestClient(app) as client:
        yield client, fake_db, otps
    app.dependency_overrides.clear()


def test_complete_staff_directory_tasks_salary_performance_activity_and_rbac(staff_ops_env):
    client, _, otps = staff_ops_env
    today_iso = datetime.now(timezone.utc).date().isoformat()
    tomorrow_iso = (datetime.now(timezone.utc).date() + timedelta(days=1)).isoformat()
    yesterday_iso = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
    month_iso = today_iso[:7]

    # Register Gym Owner
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "gymName": "Titan Barbell",
            "ownerName": "Vikram Owner",
            "email": "owner@titanbarbell.in",
            "password": "OwnerPass123",
        },
    )
    assert reg.status_code == 201

    # 1. Owner adds a new staff member (with joiningDate, salaryType, baseSalary, photo)
    s_res = client.post(
        "/api/v1/staff",
        json={
            "fullName": "Rohan Coach",
            "email": "rohan@titanbarbell.in",
            "phone": "+919811100022",
            "designation": "Head Trainer",
            "joiningDate": today_iso,
            "salaryType": "MONTHLY",
            "baseSalary": 1500000,
            "profilePhotoUrl": "data:image/png;base64,iVBORw0KGgo=",
            "permissions": [
                "dashboard.view",
                "members.view",
                "members.create",
                "members.edit",
                "memberships.view",
                "memberships.create",
                "memberships.edit",
                "payments.view",
                "payments.create",
                "tasks.manage",
            ],
        },
    )
    assert s_res.status_code == 201
    staff = s_res.json()["data"]
    staff_rec_id = staff["id"]
    staff_otp = otps[-1]
    assert staff["salaryType"] == "MONTHLY"
    assert staff["baseSalary"] == 1500000
    assert staff["joiningDate"] == today_iso

    # Second staff member to verify task ownership & salary hourly math
    s2_res = client.post(
        "/api/v1/staff",
        json={
            "fullName": "Priya Desk",
            "email": "priya@titanbarbell.in",
            "phone": "+919811100033",
            "designation": "Part-time Desk",
            "salaryType": "HOURLY",
            "hourlyRate": 25000,  # ₹250/hr
            "permissions": ["dashboard.view", "tasks.manage"],
        },
    )
    assert s2_res.status_code == 201
    staff2_id = s2_res.json()["data"]["id"]

    # 2. Owner edits staff profile
    edit_res = client.patch(
        f"/api/v1/staff/{staff_rec_id}",
        json={"designation": "Senior Floor Manager", "notes": "Morning shift lead"},
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["data"]["designation"] == "Senior Floor Manager"
    assert edit_res.json()["data"]["notes"] == "Morning shift lead"

    # 3. Owner assigns tasks (one active due tomorrow, one overdue due yesterday for staff2)
    t1_res = client.post(
        "/api/v1/staff/tasks",
        json={
            "title": "Follow up expiring members",
            "description": "Call all members expiring within 3 days",
            "assignedStaffRecordId": staff_rec_id,
            "priority": "HIGH",
            "dueDate": tomorrow_iso,
        },
    )
    assert t1_res.status_code == 201
    t1_id = t1_res.json()["data"]["id"]
    assert t1_res.json()["data"]["status"] == "PENDING"

    t2_res = client.post(
        "/api/v1/staff/tasks",
        json={
            "title": "Sanitize cardio deck",
            "description": "Overdue check",
            "assignedStaffRecordId": staff2_id,
            "priority": "URGENT",
            "dueDate": yesterday_iso,
        },
    )
    assert t2_res.status_code == 201
    assert t2_res.json()["data"]["status"] == "OVERDUE"

    # Staff 1 activates account and logs in
    client.cookies.clear()
    assert (
        client.post(
            "/api/v1/auth/staff/register",
            json={
                "staffId": staff["staffId"],
                "email": "rohan@titanbarbell.in",
                "otp": staff_otp,
                "password": "StaffPass123",
                "confirmPassword": "StaffPass123",
            },
        ).status_code
        == 201
    )

    # 14. Verify Staff CANNOT access Owner-only salary, performance, activity-logs, or staff creation/permissions
    assert client.get("/api/v1/staff/salaries").status_code == 403
    assert client.post(
        "/api/v1/staff/salaries/pay",
        json={
            "staffRecordId": staff_rec_id,
            "salaryMonth": month_iso,
            "amount": 100000,
            "paymentDate": today_iso,
            "method": "CASH",
        },
    ).status_code == 403
    assert client.get("/api/v1/staff/performance").status_code == 403
    assert client.get("/api/v1/staff/activity-logs").status_code == 403
    assert client.put(f"/api/v1/staff/{staff_rec_id}/permissions", json={"permissions": ["staff.manage"]}).status_code == 403
    assert client.post(
        "/api/v1/staff/tasks",
        json={
            "title": "Unauthorized task",
            "assignedStaffRecordId": staff_rec_id,
            "priority": "LOW",
            "dueDate": tomorrow_iso,
        },
    ).status_code == 403

    # Staff cannot update someone else's task (t2 belongs to staff2)
    assert (
        client.patch(
            f"/api/v1/staff/tasks/{t2_res.json()['data']['id']}/progress",
            json={"status": "IN_PROGRESS"},
        ).status_code
        == 403
    )

    # 4 & 5. Staff updates own task to IN_PROGRESS and then COMPLETED with completion notes
    p1 = client.patch(
        f"/api/v1/staff/tasks/{t1_id}/progress",
        json={"status": "IN_PROGRESS", "completionNotes": "Started calling members"},
    )
    assert p1.status_code == 200
    assert p1.json()["data"]["status"] == "IN_PROGRESS"

    p2 = client.patch(
        f"/api/v1/staff/tasks/{t1_id}/progress",
        json={"status": "COMPLETED", "completionNotes": "All 5 members contacted"},
    )
    assert p2.status_code == 200
    assert p2.json()["data"]["status"] == "COMPLETED"
    assert p2.json()["data"]["completionNotes"] == "All 5 members contacted"

    # Staff also performs gym operations -> feeds Performance & Activity Logs automatically
    plans = client.get("/api/v1/plans").json()["data"]
    monthly_plan = next(p for p in plans if p["planType"] == "MONTHLY")
    m_res = client.post(
        "/api/v1/members",
        json={
            "fullName": "Karan Athlete",
            "phone": "+919700012345",
            "email": "karan@athlete.in",
            "joiningDate": today_iso,
            "planId": monthly_plan["id"],
            "initialPaymentAmount": 100000,
            "paymentMethod": "UPI",
        },
    )
    assert m_res.status_code == 201
    m_id = m_res.json()["data"]["member"]["id"]
    ms_id = m_res.json()["data"]["membership"]["id"]
    assert client.patch(f"/api/v1/members/{m_id}", json={"profilePhotoUrl": "data:image/png;base64,abc"}).status_code == 200
    assert client.post(
        f"/api/v1/memberships/{ms_id}/renew",
        json={"planId": monthly_plan["id"], "initialAmount": 50000, "method": "CASH"},
    ).status_code == 201
    assert client.post(
        "/api/v1/notifications/reminder-email",
        json={
            "notificationType": "EXPIRY_2_DAY",
            "recipientEmail": "karan@athlete.in",
            "memberName": "Karan Athlete",
            "memberCode": m_res.json()["data"]["member"]["memberCode"],
            "planName": monthly_plan["name"],
            "endDate": tomorrow_iso,
            "totalFee": 180000,
            "amountPaid": 100000,
            "remainingBalance": 80000,
            "currency": "INR",
        },
    ).status_code == 200

    # Switch back to Owner
    client.cookies.clear()
    client.post(
        "/api/v1/auth/login",
        json={"email": "owner@titanbarbell.in", "password": "OwnerPass123", "role": "OWNER"},
    )

    # 6. Owner sees updated task status
    owner_tasks = client.get(f"/api/v1/staff/tasks?staffRecordId={staff_rec_id}&statusFilter=COMPLETED").json()["data"]
    assert len(owner_tasks) == 1
    assert owner_tasks[0]["completionNotes"] == "All 5 members contacted"

    # 7. Owner sets monthly salary: Base ₹15,000 + Bonus ₹1,000 - Deduction ₹500 = Net ₹15,500
    cfg_res = client.put(
        f"/api/v1/staff/{staff_rec_id}/salary-config",
        json={
            "salaryMonth": month_iso,
            "salaryType": "MONTHLY",
            "baseSalary": 1500000,
            "hourlyRate": 0,
            "hoursWorked": 0,
            "bonus": 100000,
            "deduction": 50000,
            "notes": "Prompt example salary calculation",
        },
    )
    assert cfg_res.status_code == 200
    assert cfg_res.json()["data"]["netPayable"] == 1550000
    assert cfg_res.json()["data"]["remainingPayable"] == 1550000

    # Also test hourly salary calculation on staff2 (₹250/hr * 12.5 hrs = ₹3,125)
    hr_cfg = client.put(
        f"/api/v1/staff/{staff2_id}/salary-config",
        json={
            "salaryMonth": month_iso,
            "salaryType": "HOURLY",
            "baseSalary": 0,
            "hourlyRate": 25000,
            "hoursWorked": "12.5",
            "bonus": 0,
            "deduction": 0,
        },
    )
    assert hr_cfg.status_code == 200
    assert hr_cfg.json()["data"]["netPayable"] == 312500

    # 8 & 9. Record partial salary payment ₹10,000 -> remaining ₹5,500
    sal1 = client.post(
        "/api/v1/staff/salaries/pay",
        json={
            "staffRecordId": staff_rec_id,
            "salaryMonth": month_iso,
            "amount": 1000000,
            "paymentDate": today_iso,
            "method": "BANK_TRANSFER",
            "referenceId": "NEFT-SAL-01",
            "notes": "Mid-month partial payout",
        },
    )
    assert sal1.status_code == 201
    assert sal1.json()["data"]["remainingAfter"] == 550000

    # Overpayment above remaining ₹5,500 is rejected
    overpay = client.post(
        "/api/v1/staff/salaries/pay",
        json={
            "staffRecordId": staff_rec_id,
            "salaryMonth": month_iso,
            "amount": 600000,
            "paymentDate": today_iso,
            "method": "CASH",
        },
    )
    assert overpay.status_code == 400

    # 10. Record remaining ₹5,500 -> settled (0 remaining, status PAID)
    sal2 = client.post(
        "/api/v1/staff/salaries/pay",
        json={
            "staffRecordId": staff_rec_id,
            "salaryMonth": month_iso,
            "amount": 550000,
            "paymentDate": today_iso,
            "method": "UPI",
            "referenceId": "UPI-SAL-02",
        },
    )
    assert sal2.status_code == 201
    assert sal2.json()["data"]["remainingAfter"] == 0
    sal2_id = sal2.json()["data"]["id"]

    sal_overview = client.get(f"/api/v1/staff/salaries?month={month_iso}").json()["data"]
    rohan_sal = next(s for s in sal_overview["summaries"] if s["staffRecordId"] == staff_rec_id)
    assert rohan_sal["alreadyPaid"] == 1550000
    assert rohan_sal["remainingPayable"] == 0
    assert rohan_sal["salaryStatus"] == "PAID"

    # 11. PDF salary slip generated
    slip_res = client.get(f"/api/v1/staff/salaries/payments/{sal2_id}/slip")
    assert slip_res.status_code == 200
    assert slip_res.headers["content-type"] == "application/pdf"
    assert slip_res.content.startswith(b"%PDF-")

    # 12. Performance statistics accurately calculated from database
    perf = client.get("/api/v1/staff/performance?rangePreset=TODAY").json()["data"]
    rohan_perf = next(p for p in perf if p["staffRecordId"] == staff_rec_id)
    assert rohan_perf["membersRegistered"] == 1
    assert rohan_perf["paymentsCollectedAmount"] == 150000  # ₹1,000 + ₹500
    assert rohan_perf["paymentsCollectedCount"] == 2
    assert rohan_perf["tasksAssigned"] == 1
    assert rohan_perf["tasksCompleted"] == 1
    assert rohan_perf["renewalsHandled"] == 1
    assert rohan_perf["expiryEmailsSent"] == 1

    # 13. Activity logs capture member, payment, email, task, and salary actions
    logs = client.get("/api/v1/staff/activity-logs").json()["data"]
    actions = {item["actionType"] for item in logs}
    assert {
        "STAFF_CREATED",
        "STAFF_UPDATED",
        "TASK_CREATED",
        "TASK_STATUS_CHANGED",
        "TASK_COMPLETED",
        "MEMBER_ADDED",
        "MEMBER_UPDATED",
        "PAYMENT_RECORDED",
        "MEMBERSHIP_RENEWED",
        "EXPIRY_EMAIL_SENT",
        "SALARY_PAYMENT_RECORDED",
    }.issubset(actions)
