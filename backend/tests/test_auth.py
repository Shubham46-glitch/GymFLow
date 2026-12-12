from datetime import datetime, timedelta, timezone
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional
from bson import ObjectId
from fastapi.testclient import TestClient
from pymongo.errors import DuplicateKeyError
import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.db.mongo import DatabaseNotConfiguredError, get_database  # noqa: E402
from app.main import create_app  # noqa: E402


class InMemoryCursor:
    def __init__(self, docs: List[Dict[str, Any]]) -> None:
        self._docs = docs

    def sort(self, field: str, direction: int = 1) -> "InMemoryCursor":
        reverse = direction < 0
        self._docs.sort(key=lambda d: d.get(field) or datetime.min.replace(tzinfo=timezone.utc), reverse=reverse)
        return self

    def __iter__(self):
        return iter(self._docs)


class InMemoryCollection:
    """PyMongo-compatible collection double enforcing unique indexes and sorting."""

    def __init__(self, unique_fields: Optional[List[Any]] = None) -> None:
        self.docs: List[Dict[str, Any]] = []
        self.unique_fields = unique_fields or []

    def _matches(self, doc: Dict[str, Any], filt: Dict[str, Any]) -> bool:
        for key, val in filt.items():
            if doc.get(key) != val:
                return False
        return True

    def find_one(self, filt: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        for doc in self.docs:
            if self._matches(doc, filt):
                return dict(doc)
        return None

    def find(self, filt: Dict[str, Any]) -> InMemoryCursor:
        matched = [dict(doc) for doc in self.docs if self._matches(doc, filt)]
        return InMemoryCursor(matched)

    def insert_one(self, doc: Dict[str, Any]):
        for spec in self.unique_fields:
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
        if "$set" in update:
            doc.update(update["$set"])
        if "$inc" in update:
            for key, delta in update["$inc"].items():
                doc[key] = int(doc.get(key, 0)) + int(delta)

    def update_one(self, filt: Dict[str, Any], update: Dict[str, Any]) -> None:
        for doc in self.docs:
            if self._matches(doc, filt):
                self._apply_update(doc, update)
                return

    def update_many(self, filt: Dict[str, Any], update: Dict[str, Any]) -> None:
        for doc in self.docs:
            if self._matches(doc, filt):
                self._apply_update(doc, update)

    def delete_one(self, filt: Dict[str, Any]) -> None:
        for idx, doc in enumerate(self.docs):
            if self._matches(doc, filt):
                self.docs.pop(idx)
                return


class InMemoryDatabase:
    def __init__(self) -> None:
        self.gyms = InMemoryCollection()
        self.users = InMemoryCollection(unique_fields=["email"])
        self.staff = InMemoryCollection(unique_fields=[("gymId", "staffId"), ("gymId", "email")])
        self.staff_invitations = InMemoryCollection()


@pytest.fixture()
def test_env(monkeypatch):
    sent_emails: List[Dict[str, str]] = []

    def fake_send_email(to_email: str, subject: str, html_body: str) -> bool:
        otp_match = re.search(r"Verification OTP:</strong>\s*(\d{6})", html_body)
        sent_emails.append(
            {
                "to": to_email,
                "subject": subject,
                "html": html_body,
                "otp": otp_match.group(1) if otp_match else "",
            }
        )
        return True

    monkeypatch.setattr("app.services.staff_service.send_email", fake_send_email)

    fake_db = InMemoryDatabase()
    app = create_app()
    app.dependency_overrides[get_database] = lambda: fake_db
    with TestClient(app) as client:
        yield client, fake_db, sent_emails
    app.dependency_overrides.clear()


def _register_owner(client: TestClient, gym_name: str, owner_name: str, email: str, password: str):
    return client.post(
        "/api/v1/auth/register",
        json={
            "gymName": gym_name,
            "ownerName": owner_name,
            "email": email,
            "password": password,
        },
    )


def test_owner_registration_login_refresh_and_logout(test_env):
    client, fake_db, _ = test_env
    reg = _register_owner(client, "IronCore Fitness", "Rahul Sharma", "Owner@IronCore.in", "StrongPass123")
    assert reg.status_code == 201
    assert reg.json()["data"]["user"]["role"] == "OWNER"
    assert fake_db.users.docs[0]["passwordHash"].startswith("$2")

    # Duplicate owner email rejected
    dup = _register_owner(client, "Other Gym", "Rahul", "owner@ironcore.in", "StrongPass123")
    assert dup.status_code == 409

    # Protected /auth/me works with cookie; logout revokes session
    assert client.get("/api/v1/auth/me").status_code == 200
    old_access = reg.cookies.get("gymflow_access_token")
    assert client.post("/api/v1/auth/logout").status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401
    client.cookies.set("gymflow_access_token", old_access)
    assert client.get("/api/v1/auth/me").status_code == 401
    client.cookies.clear()

    # Incorrect password fails; valid login + refresh works
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "owner@ironcore.in", "password": "WrongPassword1", "role": "OWNER"},
        ).status_code
        == 401
    )
    ok_login = client.post(
        "/api/v1/auth/login",
        json={"email": "owner@ironcore.in", "password": "StrongPass123", "role": "OWNER"},
    )
    assert ok_login.status_code == 200
    assert client.post("/api/v1/auth/refresh").status_code == 200


def test_complete_staff_invitation_otp_registration_and_rbac_workflow(test_env):
    client, fake_db, sent_emails = test_env

    # Register Owner
    owner_res = _register_owner(client, "Titan Gym", "Rahul Sharma", "owner@titan.in", "OwnerPass123")
    assert owner_res.status_code == 201
    owner_gym_id = owner_res.json()["data"]["gym"]["id"]

    # 1 & 2. Owner creates a staff record -> unique Staff ID generated, Pending Registration, OTP emailed (not in JSON)
    create_res = client.post(
        "/api/v1/staff",
        json={
            "fullName": "Ankit Verma",
            "email": "ankit@titan.in",
            "phone": "+919811122233",
            "designation": "Front Desk Manager",
            "permissions": ["dashboard.view", "members.view", "memberships.view"],
        },
    )
    assert create_res.status_code == 201
    staff_rec = create_res.json()["data"]
    staff_record_id = staff_rec["id"]
    staff_id = staff_rec["staffId"]
    assert staff_id.startswith("STF-")
    assert staff_rec["registrationStatus"] == "PENDING_REGISTRATION"
    assert staff_rec["isActive"] is False
    assert "otp" not in staff_rec and "otpHash" not in staff_rec
    assert len(sent_emails) == 1
    otp = sent_emails[0]["otp"]
    assert len(otp) == 6
    assert fake_db.staff_invitations.docs[0]["otpHash"] != otp

    # Clear owner cookies before staff registration tests
    client.cookies.clear()

    # 4. Invalid Staff ID is rejected
    bad_id = client.post(
        "/api/v1/auth/staff/register",
        json={
            "staffId": "STF-000000",
            "email": "ankit@titan.in",
            "otp": otp,
            "password": "StaffPass123",
            "confirmPassword": "StaffPass123",
        },
    )
    assert bad_id.status_code == 400
    assert bad_id.json()["error"]["code"] == "INVALID_STAFF_ID"

    # 5. Incorrect email is rejected
    bad_email = client.post(
        "/api/v1/auth/staff/register",
        json={
            "staffId": staff_id,
            "email": "wrong@titan.in",
            "otp": otp,
            "password": "StaffPass123",
            "confirmPassword": "StaffPass123",
        },
    )
    assert bad_email.status_code == 400
    assert bad_email.json()["error"]["code"] == "EMAIL_MISMATCH"

    # 6a. Incorrect OTP is rejected
    bad_otp = client.post(
        "/api/v1/auth/staff/register",
        json={
            "staffId": staff_id,
            "email": "ankit@titan.in",
            "otp": "999999" if otp != "999999" else "111111",
            "password": "StaffPass123",
            "confirmPassword": "StaffPass123",
        },
    )
    assert bad_otp.status_code == 400
    assert bad_otp.json()["error"]["code"] == "INVALID_OTP"

    # 6b. Expired OTP is rejected
    fake_db.staff_invitations.docs[0]["expiresAt"] = datetime.now(timezone.utc) - timedelta(minutes=5)
    expired_otp = client.post(
        "/api/v1/auth/staff/register",
        json={
            "staffId": staff_id,
            "email": "ankit@titan.in",
            "otp": otp,
            "password": "StaffPass123",
            "confirmPassword": "StaffPass123",
        },
    )
    assert expired_otp.status_code == 400
    assert expired_otp.json()["error"]["code"] == "OTP_EXPIRED"

    # Owner logs back in and resends fresh OTP
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "owner@titan.in", "password": "OwnerPass123", "role": "OWNER"},
        ).status_code
        == 200
    )
    resend_res = client.post(f"/api/v1/staff/{staff_record_id}/resend-otp")
    assert resend_res.status_code == 200
    fresh_otp = sent_emails[-1]["otp"]
    client.cookies.clear()

    # 3. Staff registers using valid Staff ID, registered email, fresh OTP & matching passwords
    reg_staff = client.post(
        "/api/v1/auth/staff/register",
        json={
            "staffId": staff_id,
            "email": "ankit@titan.in",
            "otp": fresh_otp,
            "password": "StaffPass123",
            "confirmPassword": "StaffPass123",
        },
    )
    assert reg_staff.status_code == 201
    reg_data = reg_staff.json()["data"]
    assert reg_data["user"]["role"] == "STAFF"
    assert reg_data["user"]["gymId"] == owner_gym_id
    assert reg_data["user"]["staffId"] == staff_id
    assert reg_data["user"]["permissions"] == ["dashboard.view", "members.view", "memberships.view"]

    # 7. Duplicate staff registration with same Staff ID is rejected (single-use)
    client.cookies.clear()
    dup_staff = client.post(
        "/api/v1/auth/staff/register",
        json={
            "staffId": staff_id,
            "email": "ankit@titan.in",
            "otp": fresh_otp,
            "password": "AnotherPass123",
            "confirmPassword": "AnotherPass123",
        },
    )
    assert dup_staff.status_code == 409
    assert dup_staff.json()["error"]["code"] == "ALREADY_REGISTERED"

    # 8. Staff logs in successfully
    staff_login = client.post(
        "/api/v1/auth/login",
        json={"email": "ankit@titan.in", "password": "StaffPass123", "role": "STAFF"},
    )
    assert staff_login.status_code == 200
    assert staff_login.json()["data"]["user"]["permissions"] == [
        "dashboard.view",
        "members.view",
        "memberships.view",
    ]

    # 9. Staff cannot access unauthorized features through direct API requests
    assert client.get("/api/v1/staff").status_code == 403
    assert (
        client.post(
            "/api/v1/staff",
            json={
                "fullName": "Rogue User",
                "email": "rogue@titan.in",
                "phone": "+919800000000",
                "designation": "Trainer",
                "permissions": ["staff.manage"],
            },
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/api/v1/staff/{staff_record_id}/permissions",
            json={"permissions": ["staff.manage", "settings.manage"]},
        ).status_code
        == 403
    )

    # 10. Owner changes permissions and the change takes effect immediately on the backend
    staff_cookies = dict(client.cookies)
    client.cookies.clear()
    client.post(
        "/api/v1/auth/login",
        json={"email": "owner@titan.in", "password": "OwnerPass123", "role": "OWNER"},
    )
    grant_res = client.put(
        f"/api/v1/staff/{staff_record_id}/permissions",
        json={"permissions": ["dashboard.view", "members.view", "staff.view"]},
    )
    assert grant_res.status_code == 200
    assert "staff.view" in grant_res.json()["data"]["permissions"]

    # Switch back to staff cookies — staff can now view /api/v1/staff immediately
    client.cookies.clear()
    for k, v in staff_cookies.items():
        client.cookies.set(k, v)
    assert client.get("/api/v1/staff").status_code == 200

    # 11. Owner deactivates staff and their access is blocked immediately (both existing cookie & new login)
    client.cookies.clear()
    client.post(
        "/api/v1/auth/login",
        json={"email": "owner@titan.in", "password": "OwnerPass123", "role": "OWNER"},
    )
    deact_res = client.patch(
        f"/api/v1/staff/{staff_record_id}/status",
        json={"isActive": False},
    )
    assert deact_res.status_code == 200
    assert deact_res.json()["data"]["isActive"] is False

    # Existing staff cookies rejected
    client.cookies.clear()
    for k, v in staff_cookies.items():
        client.cookies.set(k, v)
    assert client.get("/api/v1/auth/me").status_code == 403

    # New staff login rejected
    client.cookies.clear()
    blocked_login = client.post(
        "/api/v1/auth/login",
        json={"email": "ankit@titan.in", "password": "StaffPass123", "role": "STAFF"},
    )
    assert blocked_login.status_code == 403
    assert blocked_login.json()["error"]["code"] == "ACCOUNT_INACTIVE"


def test_revoke_invitation_reset_access_and_gym_isolation(test_env):
    client, _, sent_emails = test_env

    # Gym A Owner creates a pending staff record & revokes invitation
    _register_owner(client, "Gym Alpha", "Alpha Owner", "owner@alpha.in", "AlphaPass123")
    pending_staff = client.post(
        "/api/v1/staff",
        json={
            "fullName": "Priya Trainer",
            "email": "priya@alpha.in",
            "phone": "+919822001122",
            "designation": "Strength Coach",
            "permissions": ["dashboard.view", "members.view"],
        },
    ).json()["data"]
    otp_priya = sent_emails[-1]["otp"]

    revoke_res = client.post(f"/api/v1/staff/{pending_staff['id']}/revoke-invitation")
    assert revoke_res.status_code == 200
    assert revoke_res.json()["data"]["registrationStatus"] == "REVOKED"

    # Revoked invitation cannot register
    client.cookies.clear()
    revoked_attempt = client.post(
        "/api/v1/auth/staff/register",
        json={
            "staffId": pending_staff["staffId"],
            "email": "priya@alpha.in",
            "otp": otp_priya,
            "password": "PriyaPass123",
            "confirmPassword": "PriyaPass123",
        },
    )
    assert revoked_attempt.status_code == 403
    assert revoked_attempt.json()["error"]["code"] == "INVITATION_REVOKED"

    # Gym B Owner cannot read or modify Gym A's staff (gymId isolation)
    _register_owner(client, "Gym Beta", "Beta Owner", "owner@beta.in", "BetaPass123")
    assert client.get("/api/v1/staff").json()["data"] == []
    assert (
        client.patch(
            f"/api/v1/staff/{pending_staff['id']}",
            json={"fullName": "Hacked"},
        ).status_code
        == 404
    )

    # Gym A Owner resets access on revoked/active staff -> returns to PENDING_REGISTRATION with new OTP
    client.cookies.clear()
    client.post(
        "/api/v1/auth/login",
        json={"email": "owner@alpha.in", "password": "AlphaPass123", "role": "OWNER"},
    )
    reset_res = client.post(f"/api/v1/staff/{pending_staff['id']}/reset-access")
    assert reset_res.status_code == 200
    assert reset_res.json()["data"]["registrationStatus"] == "PENDING_REGISTRATION"
    new_otp = sent_emails[-1]["otp"]
    assert new_otp != ""


def test_unconfigured_mongodb_returns_clean_503():
    app = create_app()

    def _raise_unconfigured():
        raise DatabaseNotConfiguredError(
            "Database connection is not configured. Set MONGODB_URI in backend/.env."
        )

    app.dependency_overrides[get_database] = _raise_unconfigured
    with TestClient(app) as client:
        res = client.post(
            "/api/v1/auth/login",
            json={"email": "owner@gym.com", "password": "Password123"},
        )
        assert res.status_code == 503
        assert res.json()["error"]["code"] == "DATABASE_NOT_CONFIGURED"
    app.dependency_overrides.clear()


def test_membership_confirmation_email_dispatch_and_rbac(test_env, monkeypatch):
    client, _, sent_emails = test_env
    captured: list[dict] = []

    def fake_membership_email(to_email: str, subject: str, html_body: str) -> bool:
        captured.append({"to": to_email, "subject": subject, "html": html_body})
        return True

    monkeypatch.setattr("app.routers.notifications.send_email", fake_membership_email)

    _register_owner(client, "Email Gym", "Gym Owner", "owner@emailgym.in", "OwnerPass123")
    staff_res = client.post(
        "/api/v1/staff",
        json={
            "fullName": "Desk Staff",
            "email": "desk@emailgym.in",
            "phone": "+919800011122",
            "designation": "Front Desk",
            "permissions": ["dashboard.view", "members.view", "memberships.view"],
        },
    ).json()["data"]
    staff_otp = sent_emails[-1]["otp"]

    # Staff without memberships.create/edit cannot trigger enrollment email
    client.cookies.clear()
    client.post(
        "/api/v1/auth/staff/register",
        json={
            "staffId": staff_res["staffId"],
            "email": "desk@emailgym.in",
            "otp": staff_otp,
            "password": "StaffPass123",
            "confirmPassword": "StaffPass123",
        },
    )
    denied = client.post(
        "/api/v1/notifications/membership-email",
        json={
            "emailType": "WELCOME",
            "recipientEmail": "member@example.com",
            "memberName": "Omkar <Test>",
            "memberCode": "GF-0001",
            "planName": "Annual Elite",
            "tierLabel": "All-Inclusive Elite",
            "benefits": ["Cardio", "Locker & Shower"],
            "startDate": "2026-12-11",
            "endDate": "2027-12-10",
            "totalFee": 1440000,
            "amountPaid": 1440000,
            "remainingBalance": 0,
            "currency": "INR",
        },
    )
    assert denied.status_code == 403

    # Owner grants memberships.create -> staff can send welcome email and HTML is escaped
    client.cookies.clear()
    client.post(
        "/api/v1/auth/login",
        json={"email": "owner@emailgym.in", "password": "OwnerPass123", "role": "OWNER"},
    )
    client.put(
        f"/api/v1/staff/{staff_res['id']}/permissions",
        json={"permissions": ["dashboard.view", "members.view", "memberships.view", "memberships.create"]},
    )
    client.cookies.clear()
    client.post(
        "/api/v1/auth/login",
        json={"email": "desk@emailgym.in", "password": "StaffPass123", "role": "STAFF"},
    )
    ok_res = client.post(
        "/api/v1/notifications/membership-email",
        json={
            "emailType": "WELCOME",
            "recipientEmail": "member@example.com",
            "memberName": "Omkar <Test>",
            "memberCode": "GF-0001",
            "planName": "Annual Elite",
            "tierLabel": "All-Inclusive Elite",
            "benefits": ["Cardio", "Locker & Shower"],
            "startDate": "2026-12-11",
            "endDate": "2027-12-10",
            "totalFee": 1440000,
            "amountPaid": 1440000,
            "remainingBalance": 0,
            "currency": "INR",
        },
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["data"]["sent"] is True
    assert len(captured) == 1
    assert captured[0]["to"] == "member@example.com"
    assert "Omkar &lt;Test&gt;" in captured[0]["html"]
    assert "Annual Elite" in captured[0]["html"]

    # Staff with memberships.create can send a pre-expiry test reminder email
    rem_res = client.post(
        "/api/v1/notifications/reminder-email",
        json={
            "notificationType": "EXPIRY_7_DAY",
            "recipientEmail": "member@example.com",
            "memberName": "Omkar",
            "memberCode": "GF-0001",
            "planName": "Annual Elite",
            "endDate": "2027-12-10",
            "totalFee": 1440000,
            "amountPaid": 1000000,
            "remainingBalance": 440000,
            "currency": "INR",
        },
    )
    assert rem_res.status_code == 200
    assert rem_res.json()["data"]["sent"] is True
    assert len(captured) == 2
    assert "7 Days" in captured[1]["subject"]
    assert "4,400" in captured[1]["html"]

    # Staff without settings.manage cannot send occasion emails
    denied_occ = client.post(
        "/api/v1/notifications/occasion-email",
        json={
            "occasionTitle": "Diwali Wishes",
            "subject": "Happy Diwali from Email Gym",
            "message": "Wishing you strength & health this festive season!",
            "recipients": [{"name": "Omkar", "email": "member@example.com"}],
        },
    )
    assert denied_occ.status_code == 403

    # Owner sends festive/occasion email -> deduplicated & HTML escaped
    client.cookies.clear()
    client.post(
        "/api/v1/auth/login",
        json={"email": "owner@emailgym.in", "password": "OwnerPass123", "role": "OWNER"},
    )
    ok_occ = client.post(
        "/api/v1/notifications/occasion-email",
        json={
            "occasionTitle": "Diwali Wishes",
            "subject": "Happy Diwali!",
            "message": "Stay consistent & strong.\nGym closed Monday morning.",
            "recipients": [
                {"name": "Omkar <Member>", "email": "member@example.com"},
                {"name": "Omkar Dup", "email": "member@example.com"},
            ],
        },
    )
    assert ok_occ.status_code == 200
    assert ok_occ.json()["data"]["sentCount"] == 1
    assert ok_occ.json()["data"]["failedCount"] == 0

    # Owner sends overdue PENDING_FEE reminder email -> includes overdue subject & due date
    overdue_res = client.post(
        "/api/v1/notifications/reminder-email",
        json={
            "notificationType": "PENDING_FEE",
            "recipientEmail": "karan.demo@example.com",
            "memberName": "Karan Shah",
            "memberCode": "GF-0006",
            "planName": "Monthly Standard",
            "endDate": "2026-12-27",
            "totalFee": 450000,
            "amountPaid": 150000,
            "remainingBalance": 300000,
            "paymentDueDate": "2026-12-07",
            "isOverdue": True,
            "currency": "INR",
        },
    )
    assert overdue_res.status_code == 200
    assert overdue_res.json()["data"]["sent"] is True
    assert "Overdue Membership Fee Reminder" in captured[-1]["subject"]
    assert "2026-12-07" in captured[-1]["html"]
    assert "3,000" in captured[-1]["html"]
    assert len(captured) == 4
    assert "Omkar &lt;Member&gt;" in captured[2]["html"]
    assert "Happy Diwali!" in captured[2]["subject"]

    # Sender info + custom fee reminder email composer endpoint
    sender_res = client.get("/api/v1/notifications/sender-info")
    assert sender_res.status_code == 200
    assert "fromEmail" in sender_res.json()["data"]

    custom_fee = client.post(
        "/api/v1/notifications/custom-fee-email",
        json={
            "recipientEmail": "priya.demo@example.com",
            "memberName": "Priya Patel",
            "memberCode": "GF-0003",
            "subject": "Custom Pending Fee Follow-up",
            "message": "Hi Priya,\nPlease clear ₹3,500 by Friday.",
        },
    )
    assert custom_fee.status_code == 200
    assert custom_fee.json()["data"]["sent"] is True
    assert custom_fee.json()["data"]["recipientEmail"] == "priya.demo@example.com"
    assert captured[-1]["to"] == "priya.demo@example.com"
    assert captured[-1]["subject"] == "Custom Pending Fee Follow-up"
    assert "Please clear ₹3,500 by Friday." in captured[-1]["html"]


def test_email_service_aligns_from_address_and_plain_text(monkeypatch):
    from types import SimpleNamespace
    from app.services import email_service

    sent_msgs: list = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=15):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def starttls(self):
            pass

        def login(self, user, password):
            pass

        def send_message(self, msg, from_addr=None, to_addrs=None):
            sent_msgs.append((msg, from_addr, to_addrs))

    monkeypatch.setattr(email_service.smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(
        email_service,
        "get_settings",
        lambda: SimpleNamespace(
            email_enabled=True,
            smtp_host="smtp.gmail.com",
            smtp_port=587,
            smtp_user="realgym@gmail.com",
            smtp_password="app-password-here",
            email_from="GymFlow <wrong@gmail.com>",
        ),
    )

    ok = email_service.send_email(
        "member@example.com",
        "GymFlow — Membership Expiring",
        "<p>Hello <strong>Omkar</strong>,<br/>Your plan expires in 7 days.</p>",
    )
    assert ok is True
    assert len(sent_msgs) == 1
    msg, env_from, env_to = sent_msgs[0]
    assert env_from == "realgym@gmail.com"
    assert env_to == ["member@example.com"]
    assert msg["From"] == "GymFlow <realgym@gmail.com>"
    assert msg["Date"] is not None
    assert msg["Message-ID"] is not None
    plain_body = msg.get_body(preferencelist=("plain",)).get_content()
    assert "Hello Omkar" in plain_body
    assert "7 days" in plain_body
