from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from bson import ObjectId
from fastapi import HTTPException, status
from pymongo.database import Database
from app.deps.auth import AuthContext
from app.repositories.gym_ops_repository import (
    GymOpsRepository,
    add_duration_iso,
    derive_payment_status,
)
from app.schemas.common import DurationUnit, MembershipStatus, PaymentMethod, PlanType, UserRole
from app.services.payment_service import GymOpsService

DEMO_TAG = "DEMO"


def _shift_iso(base_date: date, offset_days: int) -> str:
    return (base_date + timedelta(days=offset_days)).isoformat()


def _build_demo_member_specs(today: date) -> List[Dict[str, Any]]:
    """Return the 6 payment-management demo member scenarios using integer paise minor units."""
    return [
        {
            "demoKey": "demo_member_1",
            "membershipDemoKey": "demo_ms_1",
            "scenario": "Fully Paid Monthly",
            "fullName": "Rahul Sharma",
            "email": "rahul.demo@example.com",
            "phone": "9000000001",
            "age": 28,
            "address": "Indiranagar, Bengaluru",
            "joiningDate": _shift_iso(today, -5),
            "planType": PlanType.MONTHLY,
            "totalFee": 400000,  # ₹4,000
            "startDate": _shift_iso(today, -5),
            "paymentDueDate": _shift_iso(today, 5),
            "transactions": [
                {
                    "idempotencyKey": "demo-pay-m1-t1",
                    "amount": 250000,  # ₹2,500
                    "method": PaymentMethod.UPI,
                    "paymentDate": _shift_iso(today, -5),
                    "referenceId": "UPI-DEMO-9001A",
                    "notes": "DEMO initial UPI installment for Rahul Sharma",
                },
                {
                    "idempotencyKey": "demo-pay-m1-t2",
                    "amount": 150000,  # ₹1,500
                    "method": PaymentMethod.CASH,
                    "paymentDate": _shift_iso(today, -2),
                    "referenceId": "CASH-DEMO-9001B",
                    "notes": "DEMO final cash balance settlement",
                },
            ],
        },
        {
            "demoKey": "demo_member_2",
            "membershipDemoKey": "demo_ms_2",
            "scenario": "Partially Paid Monthly",
            "fullName": "Amit Verma",
            "email": "amit.demo@example.com",
            "phone": "9000000002",
            "age": 31,
            "address": "Koramangala, Bengaluru",
            "joiningDate": _shift_iso(today, -4),
            "planType": PlanType.MONTHLY,
            "totalFee": 500000,  # ₹5,000
            "startDate": _shift_iso(today, -4),
            "paymentDueDate": _shift_iso(today, 10),
            "transactions": [
                {
                    "idempotencyKey": "demo-pay-m2-t1",
                    "amount": 200000,  # ₹2,000
                    "method": PaymentMethod.UPI,
                    "paymentDate": _shift_iso(today, -4),
                    "referenceId": "UPI-DEMO-9002A",
                    "notes": "DEMO partial UPI payment (₹3,000 remaining)",
                }
            ],
        },
        {
            "demoKey": "demo_member_3",
            "membershipDemoKey": "demo_ms_3",
            "scenario": "No Payment / Pending Monthly",
            "fullName": "Priya Patel",
            "email": "priya.demo@example.com",
            "phone": "9000000003",
            "age": 25,
            "address": "HSR Layout, Bengaluru",
            "joiningDate": _shift_iso(today, -1),
            "planType": PlanType.MONTHLY,
            "totalFee": 350000,  # ₹3,500
            "startDate": _shift_iso(today, -1),
            "paymentDueDate": _shift_iso(today, 7),
            "transactions": [],
        },
        {
            "demoKey": "demo_member_4",
            "membershipDemoKey": "demo_ms_4",
            "scenario": "Multiple Partial Payments Monthly",
            "fullName": "Sneha Desai",
            "email": "sneha.demo@example.com",
            "phone": "9000000004",
            "age": 29,
            "address": "Jayanagar, Bengaluru",
            "joiningDate": _shift_iso(today, -6),
            "planType": PlanType.MONTHLY,
            "totalFee": 600000,  # ₹6,000
            "startDate": _shift_iso(today, -6),
            "paymentDueDate": _shift_iso(today, 9),
            "transactions": [
                {
                    "idempotencyKey": "demo-pay-m4-t1",
                    "amount": 100000,  # ₹1,000
                    "method": PaymentMethod.CASH,
                    "paymentDate": _shift_iso(today, -6),
                    "referenceId": "CASH-DEMO-9004A",
                    "notes": "DEMO installment 1/3 (Cash)",
                },
                {
                    "idempotencyKey": "demo-pay-m4-t2",
                    "amount": 200000,  # ₹2,000
                    "method": PaymentMethod.UPI,
                    "paymentDate": _shift_iso(today, -3),
                    "referenceId": "UPI-DEMO-9004B",
                    "notes": "DEMO installment 2/3 (UPI)",
                },
                {
                    "idempotencyKey": "demo-pay-m4-t3",
                    "amount": 100000,  # ₹1,000
                    "method": PaymentMethod.BANK_TRANSFER,
                    "paymentDate": _shift_iso(today, -1),
                    "referenceId": "NEFT-DEMO-9004C",
                    "notes": "DEMO installment 3/3 (Bank Transfer)",
                },
            ],
        },
        {
            "demoKey": "demo_member_5",
            "membershipDemoKey": "demo_ms_5",
            "scenario": "Fully Paid Annual Membership",
            "fullName": "Arjun Mehta",
            "email": "arjun.demo@example.com",
            "phone": "9000000005",
            "age": 34,
            "address": "Whitefield, Bengaluru",
            "joiningDate": _shift_iso(today, -10),
            "planType": PlanType.YEARLY,
            "totalFee": 1200000,  # ₹12,000
            "startDate": _shift_iso(today, -10),
            "paymentDueDate": _shift_iso(today, 5),
            "transactions": [
                {
                    "idempotencyKey": "demo-pay-m5-t1",
                    "amount": 700000,  # ₹7,000
                    "method": PaymentMethod.UPI,
                    "paymentDate": _shift_iso(today, -10),
                    "referenceId": "UPI-DEMO-9005A",
                    "notes": "DEMO annual plan booking installment (UPI)",
                },
                {
                    "idempotencyKey": "demo-pay-m5-t2",
                    "amount": 500000,  # ₹5,000
                    "method": PaymentMethod.BANK_TRANSFER,
                    "paymentDate": _shift_iso(today, -5),
                    "referenceId": "IMPS-DEMO-9005B",
                    "notes": "DEMO annual plan final settlement (Bank Transfer)",
                },
            ],
        },
        {
            "demoKey": "demo_member_6",
            "membershipDemoKey": "demo_ms_6",
            "scenario": "Overdue Payment Monthly",
            "fullName": "Karan Shah",
            "email": "karan.demo@example.com",
            "phone": "9000000006",
            "age": 27,
            "address": "MG Road, Bengaluru",
            "joiningDate": _shift_iso(today, -15),
            "planType": PlanType.MONTHLY,
            "totalFee": 450000,  # ₹4,500
            "startDate": _shift_iso(today, -15),
            # Past due date so backend derive_payment_status dynamically evaluates OVERDUE
            "paymentDueDate": _shift_iso(today, -5),
            "transactions": [
                {
                    "idempotencyKey": "demo-pay-m6-t1",
                    "amount": 150000,  # ₹1,500
                    "method": PaymentMethod.CASH,
                    "paymentDate": _shift_iso(today, -15),
                    "referenceId": "CASH-DEMO-9006A",
                    "notes": "DEMO partial cash payment before due date (₹3,000 overdue)",
                }
            ],
        },
    ]


def _resolve_owner_and_gym(
    db: Database,
    *,
    gym_id: Optional[str] = None,
    owner_email: Optional[str] = None,
) -> tuple[Dict[str, Any], Dict[str, Any]]:
    owner_doc: Optional[Dict[str, Any]] = None
    gym_doc: Optional[Dict[str, Any]] = None

    if owner_email:
        owner_doc = db.users.find_one({"email": owner_email.strip().lower(), "role": UserRole.OWNER.value})
        if owner_doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "OWNER_NOT_FOUND", "message": f"Owner account not found for {owner_email}."},
            )
        gym_doc = db.gyms.find_one({"_id": owner_doc["gymId"]})
    elif gym_id:
        oid = GymOpsRepository.to_object_id(gym_id)
        if oid is None:
            raise HTTPException(status_code=400, detail={"code": "INVALID_GYM_ID", "message": "Invalid gymId."})
        gym_doc = db.gyms.find_one({"_id": oid})
        if gym_doc is not None:
            owner_doc = db.users.find_one(
                {"gymId": oid, "role": UserRole.OWNER.value, "isActive": True}
            ) or db.users.find_one({"gymId": oid, "role": UserRole.OWNER.value})
    else:
        gym_doc = db.gyms.find_one({"status": "ACTIVE"}) or db.gyms.find_one()
        if gym_doc is not None:
            owner_doc = db.users.find_one(
                {"gymId": gym_doc["_id"], "role": UserRole.OWNER.value, "isActive": True}
            ) or db.users.find_one({"gymId": gym_doc["_id"], "role": UserRole.OWNER.value})

    if gym_doc is None or owner_doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "GYM_OR_OWNER_MISSING",
                "message": "No active gym and Owner user found. Register a Gym Owner account first.",
            },
        )
    return gym_doc, owner_doc


def seed_payment_demo_data(
    db: Database,
    *,
    gym_id: Optional[str] = None,
    owner_email: Optional[str] = None,
) -> Dict[str, Any]:
    """Idempotently seed the 6 Payment Management demo members, memberships, and immutable payments."""
    gym_doc, owner_doc = _resolve_owner_and_gym(db, gym_id=gym_id, owner_email=owner_email)
    gym_oid: ObjectId = gym_doc["_id"]
    owner_auth = AuthContext(
        user_id=str(owner_doc["_id"]),
        gym_id=str(gym_oid),
        role=UserRole.OWNER,
        permissions=[],
        token_version=int(owner_doc.get("tokenVersion", 0)),
    )

    repo = GymOpsRepository(db)
    ops = GymOpsService(db)
    plans = repo.list_plans(gym_oid)
    plan_by_type: Dict[str, Dict[str, Any]] = {p["planType"]: p for p in plans}
    monthly_plan = plan_by_type.get(PlanType.MONTHLY.value) or plans[0]
    yearly_plan = plan_by_type.get(PlanType.YEARLY.value) or plans[-1]

    today = datetime.now(timezone.utc).date()
    specs = _build_demo_member_specs(today)

    members_created = 0
    members_existing = 0
    memberships_created = 0
    transactions_created = 0
    transactions_existing = 0
    skipped_real_conflicts: List[str] = []
    seeded_members: List[Dict[str, Any]] = []

    for spec in specs:
        existing_member = db.members.find_one({"gymId": gym_oid, "phone": spec["phone"]})
        if existing_member is not None and not existing_member.get("isDemo"):
            skipped_real_conflicts.append(
                f"{spec['fullName']} ({spec['phone']}) skipped because a non-demo member owns this phone."
            )
            continue

        if existing_member is None:
            member_doc = repo.create_member(
                gym_oid,
                {
                    "fullName": spec["fullName"],
                    "phone": spec["phone"],
                    "email": spec["email"],
                    "age": spec["age"],
                    "dateOfBirth": None,
                    "address": spec["address"],
                    "emergencyContact": None,
                    "joiningDate": spec["joiningDate"],
                    "profilePhotoUrl": None,
                    "notes": f"[DEMO] {spec['scenario']}",
                    "isDemo": True,
                    "demoTag": DEMO_TAG,
                    "demoKey": spec["demoKey"],
                },
            )
            members_created += 1
        else:
            member_doc = existing_member
            members_existing += 1

        plan_doc = yearly_plan if spec["planType"] == PlanType.YEARLY else monthly_plan
        ms_doc = db.memberships.find_one(
            {
                "gymId": gym_oid,
                "memberId": member_doc["_id"],
                "demoKey": spec["membershipDemoKey"],
            }
        )
        if ms_doc is None:
            end_date = add_duration_iso(
                spec["startDate"],
                int(plan_doc["durationValue"]),
                DurationUnit(plan_doc["durationUnit"]),
            )
            total_fee = int(spec["totalFee"])
            initial_status = derive_payment_status(total_fee, 0, spec["paymentDueDate"])
            ms_doc = repo.create_membership(
                gym_oid,
                {
                    "memberId": member_doc["_id"],
                    "planId": plan_doc["_id"],
                    "planName": plan_doc["name"],
                    "planType": plan_doc["planType"],
                    "startDate": spec["startDate"],
                    "originalEndDate": end_date,
                    "endDate": end_date,
                    "paymentDueDate": spec["paymentDueDate"],
                    "status": MembershipStatus.ACTIVE.value,
                    "totalFrozenDays": 0,
                    "renewedFromMembershipId": None,
                    "totalFee": total_fee,
                    "amountPaid": 0,
                    "remainingBalance": total_fee,
                    "storedPaymentStatus": initial_status.value,
                    "isDemo": True,
                    "demoTag": DEMO_TAG,
                    "demoKey": spec["membershipDemoKey"],
                },
            )
            memberships_created += 1

        for txn in spec["transactions"]:
            scoped_idem = f"{gym_oid}:{txn['idempotencyKey']}"
            existing_pay = repo.find_payment_by_idempotency_key(gym_oid, scoped_idem)
            if existing_pay is not None:
                transactions_existing += 1
                continue

            ops._record_payment_core(
                auth=owner_auth,
                gym_oid=gym_oid,
                member_doc=member_doc,
                ms_doc=ms_doc,
                amount=int(txn["amount"]),
                method=txn["method"],
                payment_date=txn["paymentDate"],
                reference_id=txn["referenceId"],
                notes=txn["notes"],
                idempotency_key=scoped_idem,
                is_demo=True,
                demo_tag=DEMO_TAG,
            )
            transactions_created += 1
            refreshed = repo.find_membership(gym_oid, str(ms_doc["_id"]))
            if refreshed is not None:
                ms_doc = refreshed

        latest_ms = repo.find_membership(gym_oid, str(ms_doc["_id"])) or ms_doc
        derived = derive_payment_status(
            int(latest_ms["totalFee"]),
            int(latest_ms["amountPaid"]),
            latest_ms.get("paymentDueDate"),
        )
        seeded_members.append(
            {
                "memberCode": member_doc["memberCode"],
                "fullName": member_doc["fullName"],
                "email": member_doc["email"],
                "phone": member_doc["phone"],
                "scenario": spec["scenario"],
                "planName": latest_ms["planName"],
                "totalFee": int(latest_ms["totalFee"]),
                "amountPaid": int(latest_ms["amountPaid"]),
                "remainingBalance": max(0, int(latest_ms["totalFee"]) - int(latest_ms["amountPaid"])),
                "paymentStatus": derived.value,
                "paymentDueDate": latest_ms.get("paymentDueDate"),
                "transactionCount": len(spec["transactions"]),
            }
        )

    stats = ops.get_payment_dashboard_stats(owner_auth, range_preset="ALL")
    return {
        "gymId": str(gym_oid),
        "gymName": gym_doc.get("name"),
        "ownerEmail": owner_doc.get("email"),
        "ownerName": owner_doc.get("name"),
        "membersCreated": members_created,
        "membersAlreadyExisted": members_existing,
        "membershipsCreated": memberships_created,
        "transactionsCreated": transactions_created,
        "transactionsAlreadyExisted": transactions_existing,
        "skippedRealConflicts": skipped_real_conflicts,
        "demoMembers": seeded_members,
        "dashboardStats": stats.model_dump(),
    }


def reset_payment_demo_data(
    db: Database,
    *,
    gym_id: Optional[str] = None,
    owner_email: Optional[str] = None,
) -> Dict[str, Any]:
    """Delete ONLY records marked isDemo=True inside the target gym, leaving all real data untouched."""
    gym_doc, _ = _resolve_owner_and_gym(db, gym_id=gym_id, owner_email=owner_email)
    gym_oid: ObjectId = gym_doc["_id"]

    demo_filter = {"gymId": gym_oid, "isDemo": True}
    audit_res = db.audit_logs.delete_many(demo_filter)
    pay_res = db.payments.delete_many(demo_filter)
    ms_res = db.memberships.delete_many(demo_filter)
    mem_res = db.members.delete_many(demo_filter)

    return {
        "gymId": str(gym_oid),
        "gymName": gym_doc.get("name"),
        "deletedMembers": mem_res.deleted_count,
        "deletedMemberships": ms_res.deleted_count,
        "deletedPayments": pay_res.deleted_count,
        "deletedAuditLogs": audit_res.deleted_count,
    }


def seed_expiry_demo_members(
    db: Database,
    *,
    gym_id: Optional[str] = None,
    owner_email: Optional[str] = None,
) -> Dict[str, Any]:
    """Idempotently seed 2 demo members: one Expiring Tomorrow and one Expired."""
    gym_doc, owner_doc = _resolve_owner_and_gym(db, gym_id=gym_id, owner_email=owner_email)
    gym_oid: ObjectId = gym_doc["_id"]
    owner_auth = AuthContext(
        user_id=str(owner_doc["_id"]),
        gym_id=str(gym_oid),
        role=UserRole.OWNER,
        permissions=[],
        token_version=int(owner_doc.get("tokenVersion", 0)),
    )

    repo = GymOpsRepository(db)
    ops = GymOpsService(db)
    plans = repo.list_plans(gym_oid)
    monthly_plan = next((p for p in plans if p["planType"] == PlanType.MONTHLY.value), plans[0])
    today = datetime.now(timezone.utc).date()

    specs = [
        {
            "demoKey": "demo_expiry_tomorrow",
            "membershipDemoKey": "demo_ms_expiry_tomorrow",
            "scenario": "Expiring Tomorrow",
            "fullName": "Vikram Nair",
            "email": "vikram.demo@example.com",
            "phone": "9000000007",
            "age": 29,
            "address": "BTM Layout, Bengaluru",
            "joiningDate": _shift_iso(today, -29),
            "startDate": _shift_iso(today, -29),
            "endDate": _shift_iso(today, 1),
            "status": MembershipStatus.ACTIVE.value,
            "totalFee": int(monthly_plan["price"]),
            "idempotencyKey": "demo-pay-m7-t1",
            "method": PaymentMethod.UPI,
            "referenceId": "UPI-DEMO-9007A",
        },
        {
            "demoKey": "demo_expiry_expired",
            "membershipDemoKey": "demo_ms_expiry_expired",
            "scenario": "Expired Membership",
            "fullName": "Meera Joshi",
            "email": "meera.demo@example.com",
            "phone": "9000000008",
            "age": 26,
            "address": "JP Nagar, Bengaluru",
            "joiningDate": _shift_iso(today, -33),
            "startDate": _shift_iso(today, -33),
            "endDate": _shift_iso(today, -3),
            "status": MembershipStatus.EXPIRED.value,
            "totalFee": int(monthly_plan["price"]),
            "idempotencyKey": "demo-pay-m8-t1",
            "method": PaymentMethod.CASH,
            "referenceId": "CASH-DEMO-9008A",
        },
    ]

    created_members = 0
    created_memberships = 0
    created_payments = 0
    items: List[Dict[str, Any]] = []

    for spec in specs:
        member_doc = db.members.find_one({"gymId": gym_oid, "phone": spec["phone"]})
        if member_doc is not None and not member_doc.get("isDemo"):
            continue
        if member_doc is None:
            member_doc = repo.create_member(
                gym_oid,
                {
                    "fullName": spec["fullName"],
                    "phone": spec["phone"],
                    "email": spec["email"],
                    "age": spec["age"],
                    "dateOfBirth": None,
                    "address": spec["address"],
                    "emergencyContact": None,
                    "joiningDate": spec["joiningDate"],
                    "profilePhotoUrl": None,
                    "notes": f"[DEMO] {spec['scenario']}",
                    "isDemo": True,
                    "demoTag": DEMO_TAG,
                    "demoKey": spec["demoKey"],
                },
            )
            created_members += 1

        ms_doc = db.memberships.find_one(
            {"gymId": gym_oid, "memberId": member_doc["_id"], "demoKey": spec["membershipDemoKey"]}
        )
        if ms_doc is None:
            total_fee = spec["totalFee"]
            ms_doc = repo.create_membership(
                gym_oid,
                {
                    "memberId": member_doc["_id"],
                    "planId": monthly_plan["_id"],
                    "planName": monthly_plan["name"],
                    "planType": monthly_plan["planType"],
                    "startDate": spec["startDate"],
                    "originalEndDate": spec["endDate"],
                    "endDate": spec["endDate"],
                    "paymentDueDate": spec["startDate"],
                    "status": spec["status"],
                    "totalFrozenDays": 0,
                    "renewedFromMembershipId": None,
                    "totalFee": total_fee,
                    "amountPaid": 0,
                    "remainingBalance": total_fee,
                    "storedPaymentStatus": derive_payment_status(total_fee, 0, spec["startDate"]).value,
                    "isDemo": True,
                    "demoTag": DEMO_TAG,
                    "demoKey": spec["membershipDemoKey"],
                },
            )
            created_memberships += 1

        scoped_idem = f"{gym_oid}:{spec['idempotencyKey']}"
        if repo.find_payment_by_idempotency_key(gym_oid, scoped_idem) is None:
            ops._record_payment_core(
                auth=owner_auth,
                gym_oid=gym_oid,
                member_doc=member_doc,
                ms_doc=ms_doc,
                amount=spec["totalFee"],
                method=spec["method"],
                payment_date=spec["startDate"],
                reference_id=spec["referenceId"],
                notes=f"DEMO full payment ({spec['scenario']})",
                idempotency_key=scoped_idem,
                is_demo=True,
                demo_tag=DEMO_TAG,
            )
            created_payments += 1

        items.append(
            {
                "memberCode": member_doc["memberCode"],
                "fullName": member_doc["fullName"],
                "email": member_doc["email"],
                "phone": member_doc["phone"],
                "planName": monthly_plan["name"],
                "startDate": spec["startDate"],
                "endDate": spec["endDate"],
                "membershipStatus": spec["status"],
                "scenario": spec["scenario"],
            }
        )

    return {
        "gymId": str(gym_oid),
        "gymName": gym_doc.get("name"),
        "membersCreated": created_members,
        "membershipsCreated": created_memberships,
        "paymentsCreated": created_payments,
        "members": items,
    }
