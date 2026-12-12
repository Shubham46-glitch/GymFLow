from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import hashlib
from typing import Any, Dict, List, Optional
from bson import ObjectId
from pymongo.database import Database
from app.core.security import hash_password
from app.deps.auth import AuthContext
from app.repositories.gym_ops_repository import (
    GymOpsRepository,
    add_days_iso,
    add_duration_iso,
    derive_payment_status,
)
from app.repositories.staff_repository import StaffRepository
from app.schemas.common import (
    DurationUnit,
    MembershipStatus,
    PaymentMethod,
    PlanType,
    RegistrationStatus,
    SalaryType,
    StaffPermission,
    TaskPriority,
    TaskStatus,
    UserRole,
)
from app.schemas.gym_ops import PaymentReversalRequest
from app.schemas.staff import StaffSalaryConfigRequest, StaffSalaryPaymentRequest, StaffTaskCreateRequest
from app.services.activity_logger import log_staff_activity
from app.services.demo_seed_service import _resolve_owner_and_gym
from app.services.payment_service import GymOpsService
from app.services.staff_ops_service import StaffOpsService

SHOWCASE_TAG = "SHOWCASE_5_50"


def _shift_iso(base_date: date, offset_days: int) -> str:
    return (base_date + timedelta(days=offset_days)).isoformat()


def _build_5_staff_specs() -> List[Dict[str, Any]]:
    return [
        {
            "key": "showcase_staff_1",
            "staffId": "STF-SHOW01",
            "fullName": "Rohan Kulkarni",
            "email": "rohan.staff@funandfit.com",
            "phone": "9810000101",
            "designation": "Operations Manager",
            "salaryType": SalaryType.MONTHLY,
            "baseSalary": 2400000,  # ₹24,000
            "hourlyRate": 0,
            "hoursWorked": Decimal("0"),
            "bonus": 250000,  # ₹2,500
            "deduction": 0,
            "salaryPayments": [
                {"amount": 2650000, "method": PaymentMethod.BANK_TRANSFER, "ref": "NEFT-SAL-01", "notes": "Full monthly salary settled"}
            ],
            "active": True,
            "permissions": [
                StaffPermission.DASHBOARD_VIEW.value,
                StaffPermission.MEMBERS_VIEW.value,
                StaffPermission.MEMBERS_CREATE.value,
                StaffPermission.MEMBERS_EDIT.value,
                StaffPermission.MEMBERSHIPS_VIEW.value,
                StaffPermission.MEMBERSHIPS_CREATE.value,
                StaffPermission.MEMBERSHIPS_EDIT.value,
                StaffPermission.PAYMENTS_VIEW.value,
                StaffPermission.PAYMENTS_CREATE.value,
                StaffPermission.REPORTS_VIEW.value,
            ],
        },
        {
            "key": "showcase_staff_2",
            "staffId": "STF-SHOW02",
            "fullName": "Neha Deshmukh",
            "email": "neha.staff@funandfit.com",
            "phone": "9810000102",
            "designation": "Senior Fitness Coach",
            "salaryType": SalaryType.MONTHLY,
            "baseSalary": 2000000,  # ₹20,000
            "hourlyRate": 0,
            "hoursWorked": Decimal("0"),
            "bonus": 150000,  # ₹1,500
            "deduction": 50000,  # ₹500
            "salaryPayments": [
                {"amount": 1200000, "method": PaymentMethod.UPI, "ref": "UPI-SAL-02", "notes": "Mid-month salary installment"}
            ],
            "active": True,
            "permissions": [
                StaffPermission.DASHBOARD_VIEW.value,
                StaffPermission.MEMBERS_VIEW.value,
                StaffPermission.MEMBERS_CREATE.value,
                StaffPermission.MEMBERS_EDIT.value,
                StaffPermission.MEMBERSHIPS_VIEW.value,
                StaffPermission.MEMBERSHIPS_CREATE.value,
                StaffPermission.MEMBERSHIPS_EDIT.value,
                StaffPermission.PAYMENTS_VIEW.value,
            ],
        },
        {
            "key": "showcase_staff_3",
            "staffId": "STF-SHOW03",
            "fullName": "Siddharth Rao",
            "email": "siddharth.staff@funandfit.com",
            "phone": "9810000103",
            "designation": "Billing & Front Desk",
            "salaryType": SalaryType.MONTHLY,
            "baseSalary": 1800000,  # ₹18,000
            "hourlyRate": 0,
            "hoursWorked": Decimal("0"),
            "bonus": 0,
            "deduction": 0,
            "salaryPayments": [],  # Pending payout
            "active": True,
            "permissions": [
                StaffPermission.DASHBOARD_VIEW.value,
                StaffPermission.MEMBERS_VIEW.value,
                StaffPermission.MEMBERSHIPS_VIEW.value,
                StaffPermission.PAYMENTS_VIEW.value,
                StaffPermission.PAYMENTS_CREATE.value,
                StaffPermission.REPORTS_VIEW.value,
            ],
        },
        {
            "key": "showcase_staff_4",
            "staffId": "STF-SHOW04",
            "fullName": "Kavita Sharma",
            "email": "kavita.staff@funandfit.com",
            "phone": "9810000104",
            "designation": "Personal Trainer (Hourly)",
            "salaryType": SalaryType.HOURLY,
            "baseSalary": 0,
            "hourlyRate": 50000,  # ₹500/hr
            "hoursWorked": Decimal("38"),  # ₹19,000
            "bonus": 100000,  # ₹1,000
            "deduction": 0,
            "salaryPayments": [
                {"amount": 1000000, "method": PaymentMethod.UPI, "ref": "UPI-SAL-04", "notes": "Partial hourly payout"}
            ],
            "active": True,
            "permissions": [
                StaffPermission.DASHBOARD_VIEW.value,
                StaffPermission.MEMBERS_VIEW.value,
                StaffPermission.MEMBERSHIPS_VIEW.value,
                StaffPermission.MEMBERSHIPS_EDIT.value,
            ],
        },
        {
            "key": "showcase_staff_5",
            "staffId": "STF-SHOW05",
            "fullName": "Manish Tiwari",
            "email": "manish.staff@funandfit.com",
            "phone": "9810000105",
            "designation": "Floor Trainer",
            "salaryType": SalaryType.MONTHLY,
            "baseSalary": 1500000,  # ₹15,000
            "hourlyRate": 0,
            "hoursWorked": Decimal("0"),
            "bonus": 0,
            "deduction": 0,
            "salaryPayments": [],
            "active": False,  # Pending Registration invitation showcase
            "permissions": [
                StaffPermission.DASHBOARD_VIEW.value,
                StaffPermission.MEMBERS_VIEW.value,
                StaffPermission.MEMBERSHIPS_VIEW.value,
            ],
        },
    ]


MEMBER_NAMES = [
    "Aarav Deshpande",  # #1 Flagship All-Features Showcase Member
    "Ananya Iyer",
    "Vivaan Malhotra",
    "Diya Chatterjee",
    "Kabir Bansal",
    "Ishita Kulkarni",
    "Rohan Kapoor",
    "Saanvi Menon",
    "Aditya Saxena",
    "Tanvi Bhardwaj",
    "Reyansh Gupta",
    "Meera Krishnan",
    "Kunal Deshmukh",
    "Prisha Agarwal",
    "Devansh Chauhan",
    "Niharika Shetty",
    "Arnav Sengupta",
    "Riya Chawla",
    "Harshvardhan Joshi",
    "Pooja Gokhale",
    "Yashwant Reddy",
    "Simran Kaur",
    "Nikhil Bhatia",
    "Shruti Gokarn",
    "Parthiv Shah",
    "Aditi Nambiar",
    "Varun Thakur",
    "Komal Rathore",
    "Samarth Patil",
    "Zoya Siddiqui",
    "Omkar Sawant",
    "Aishwarya Hegde",
    "Pranav Kulkarni",
    "Bhavna Solanki",
    "Tushar Varma",
    "Kritika Arora",
    "Gaurav Pandey",
    "Snehalata Kamble",
    "Raghavendra Pai",
    "Pallavi Mahajan",
    "Abhinav Dubey",
    "Muskaan Shaikh",
    "Darshan Trivedi",
    "Mrunal Phadke",
    "Chetan Salunkhe",
    "Aakanksha Dixit",
    "Saurabh Tiwari",
    "Jhanvi Parekh",
    "Mayank Rawat",
    "Ritika Bose",
]

CITIES = [
    "Koregaon Park, Pune",
    "Baner Road, Pune",
    "Viman Nagar, Pune",
    "Kothrud, Pune",
    "Aundh, Pune",
    "Wakad, Pune",
    "Hinjewadi Phase 2, Pune",
    "Kalyani Nagar, Pune",
    "Shivajinagar, Pune",
    "Hadapsar, Pune",
]


def seed_showcase_5_staff_50_members(
    db: Database,
    *,
    gym_id: Optional[str] = None,
    owner_email: Optional[str] = None,
) -> Dict[str, Any]:
    """Idempotently seed 5 Staff (with tasks, salaries, permissions, logs) and 50 Members covering all features."""
    gym_doc, owner_doc = _resolve_owner_and_gym(db, gym_id=gym_id, owner_email=owner_email)
    gym_oid: ObjectId = gym_doc["_id"]
    now = datetime.now(timezone.utc)
    today = now.date()
    salary_month = today.isoformat()[:7]

    owner_auth = AuthContext(
        user_id=str(owner_doc["_id"]),
        gym_id=str(gym_oid),
        role=UserRole.OWNER,
        permissions=[],
        token_version=int(owner_doc.get("tokenVersion", 0)),
    )

    repo = GymOpsRepository(db)
    ops = GymOpsService(db)
    staff_repo = StaffRepository(db)
    staff_ops = StaffOpsService(db)

    plans = repo.list_plans(gym_oid)
    plan_by_type: Dict[str, Dict[str, Any]] = {p["planType"]: p for p in plans}
    monthly_plan = plan_by_type.get(PlanType.MONTHLY.value, plans[0])
    quarterly_plan = plan_by_type.get(PlanType.QUARTERLY.value, plans[0])
    six_month_plan = plan_by_type.get(PlanType.SIX_MONTH.value, plans[-1])
    yearly_plan = plan_by_type.get(PlanType.YEARLY.value, plans[-1])
    ordered_plans = [monthly_plan, quarterly_plan, six_month_plan, yearly_plan]

    # ------------------------------------------------------------------
    # 1. Seed 5 Staff Records + Users + Salaries + Tasks
    # ------------------------------------------------------------------
    staff_specs = _build_5_staff_specs()
    staff_password_hash = hash_password("Staff@1234")
    staff_docs_by_key: Dict[str, Dict[str, Any]] = {}
    staff_auths: List[AuthContext] = []
    staff_created = 0

    for spec in staff_specs:
        email = spec["email"].lower()
        existing_staff = staff_repo.find_staff_by_email_in_gym(gym_oid, email)
        if existing_staff is None:
            user_id: Optional[ObjectId] = None
            reg_status = RegistrationStatus.PENDING_REGISTRATION.value
            is_active = False
            reg_at = None

            if spec["active"]:
                existing_user = db.users.find_one({"email": email})
                if existing_user is None:
                    user_id = ObjectId()
                    db.users.insert_one(
                        {
                            "_id": user_id,
                            "gymId": gym_oid,
                            "name": spec["fullName"],
                            "email": email,
                            "passwordHash": staff_password_hash,
                            "role": UserRole.STAFF.value,
                            "permissions": spec["permissions"],
                            "isActive": True,
                            "tokenVersion": 0,
                            "isDemo": True,
                            "demoTag": SHOWCASE_TAG,
                            "createdAt": now,
                            "updatedAt": now,
                        }
                    )
                else:
                    user_id = existing_user["_id"]
                reg_status = RegistrationStatus.ACTIVE.value
                is_active = True
                reg_at = now - timedelta(days=14)

            staff_doc = {
                "_id": ObjectId(),
                "gymId": gym_oid,
                "userId": user_id,
                "staffId": spec["staffId"],
                "fullName": spec["fullName"],
                "email": email,
                "phone": spec["phone"],
                "designation": spec["designation"],
                "joiningDate": _shift_iso(today, -30),
                "profilePhotoUrl": None,
                "salaryType": spec["salaryType"].value,
                "baseSalary": spec["baseSalary"],
                "hourlyRate": spec["hourlyRate"],
                "notes": f"[{SHOWCASE_TAG}] {spec['designation']}",
                "permissions": spec["permissions"],
                "registrationStatus": reg_status,
                "isActive": is_active,
                "registeredAt": reg_at,
                "createdBy": owner_doc["_id"],
                "isDemo": True,
                "demoTag": SHOWCASE_TAG,
                "createdAt": now - timedelta(days=30),
                "updatedAt": now,
            }
            db.staff.insert_one(staff_doc)
            staff_created += 1

            if not spec["active"]:
                otp_hash = hashlib.sha256(f"123456:{spec['staffId']}".encode()).hexdigest()
                staff_repo.create_invitation(
                    gym_id=gym_oid,
                    staff_record_id=staff_doc["_id"],
                    staff_id=spec["staffId"],
                    email=email,
                    otp_hash=otp_hash,
                    expire_minutes=60 * 24,
                    max_attempts=5,
                )

            # Configure monthly/hourly salary & payouts via real service
            staff_ops.set_monthly_salary_config(
                owner_auth,
                str(staff_doc["_id"]),
                StaffSalaryConfigRequest(
                    salaryMonth=salary_month,
                    salaryType=spec["salaryType"],
                    baseSalary=spec["baseSalary"],
                    hourlyRate=spec["hourlyRate"],
                    hoursWorked=spec["hoursWorked"],
                    bonus=spec["bonus"],
                    deduction=spec["deduction"],
                    notes=f"{spec['designation']} {salary_month} schedule",
                ),
            )
            for idx, sp in enumerate(spec["salaryPayments"], start=1):
                staff_ops.record_salary_payment(
                    owner_auth,
                    StaffSalaryPaymentRequest(
                        staffRecordId=str(staff_doc["_id"]),
                        salaryMonth=salary_month,
                        amount=sp["amount"],
                        paymentDate=_shift_iso(today, -3),
                        method=sp["method"],
                        referenceId=sp["ref"],
                        notes=sp["notes"],
                        idempotencyKey=f"{SHOWCASE_TAG}:sal:{spec['staffId']}:{idx}",
                    ),
                )
        else:
            staff_doc = existing_staff

        staff_docs_by_key[spec["key"]] = staff_doc
        if staff_doc.get("isActive") and staff_doc.get("userId"):
            staff_auths.append(
                AuthContext(
                    user_id=str(staff_doc["userId"]),
                    gym_id=str(gym_oid),
                    role=UserRole.STAFF,
                    permissions=list(staff_doc.get("permissions", [])),
                    token_version=0,
                )
            )

    # Seed 10 tasks across the staff covering PENDING, IN_PROGRESS, COMPLETED, OVERDUE
    task_seeds = [
        ("showcase_staff_1", "Audit daily UPI & Cash settlement", "Verify daily payment receipts against bank deposits.", TaskPriority.HIGH, 0, TaskStatus.COMPLETED, "All receipts reconciled cleanly."),
        ("showcase_staff_1", "Call expiring 3-day members for renewal", "Follow up with members expiring within 72 hours.", TaskPriority.URGENT, 1, TaskStatus.IN_PROGRESS, None),
        ("showcase_staff_2", "Conduct morning orientation batch", "Guide newly enrolled Quarterly Pro members.", TaskPriority.MEDIUM, 2, TaskStatus.PENDING, None),
        ("showcase_staff_2", "Update Annual Elite body composition logs", "Record monthly InBody scans for Annual Elite members.", TaskPriority.HIGH, -2, TaskStatus.OVERDUE, None),
        ("showcase_staff_3", "Prepare pending balance follow-up list", "Send fee reminder emails to overdue & partial accounts.", TaskPriority.HIGH, 0, TaskStatus.IN_PROGRESS, None),
        ("showcase_staff_3", "Issue printed PDF bills for walk-ins", "Ensure every walk-in enrollment received an email PDF bill.", TaskPriority.LOW, -1, TaskStatus.COMPLETED, "Sent PDF bills to all new enrollments."),
        ("showcase_staff_4", "Lead evening HIIT conditioning session", "Run 6:30 PM functional circuit for Core & Elite members.", TaskPriority.MEDIUM, 1, TaskStatus.PENDING, None),
        ("showcase_staff_4", "Inspect squat rack & cable safety pins", "Weekly floor safety inspection checklist.", TaskPriority.URGENT, -3, TaskStatus.OVERDUE, None),
        ("showcase_staff_5", "Complete Staff ID onboarding activation", "Activate STF-SHOW05 login using email OTP.", TaskPriority.HIGH, 3, TaskStatus.PENDING, None),
        ("showcase_staff_1", "Review frozen membership extension dates", "Confirm freeze reasons and resume dates with members.", TaskPriority.LOW, 4, TaskStatus.PENDING, None),
    ]
    tasks_created = 0
    for idx, (s_key, title, desc, prio, due_off, tgt_status, comp_note) in enumerate(task_seeds, start=1):
        s_doc = staff_docs_by_key[s_key]
        existing_task = db.staff_tasks.find_one(
            {"gymId": gym_oid, "assignedStaffRecordId": s_doc["_id"], "title": title}
        )
        if existing_task is None:
            created_task = staff_ops.create_task(
                owner_auth,
                StaffTaskCreateRequest(
                    title=title,
                    description=desc,
                    assignedStaffRecordId=str(s_doc["_id"]),
                    priority=prio,
                    dueDate=_shift_iso(today, due_off),
                ),
            )
            tasks_created += 1
            if tgt_status in (TaskStatus.COMPLETED, TaskStatus.IN_PROGRESS):
                update_fields: Dict[str, Any] = {"status": tgt_status.value, "updatedAt": now}
                if tgt_status == TaskStatus.COMPLETED:
                    update_fields["completedAt"] = now - timedelta(hours=4)
                    update_fields["completedByName"] = s_doc["fullName"]
                    update_fields["completionNotes"] = comp_note
                    log_staff_activity(
                        db,
                        gym_id=gym_oid,
                        actor_user_id=str(s_doc.get("userId") or owner_doc["_id"]),
                        actor_name=s_doc["fullName"],
                        actor_role="STAFF",
                        action_type="TASK_COMPLETED",
                        description=f"Completed task '{title}'.",
                        entity_type="TASK",
                        entity_id=created_task.id,
                        staff_record_id=s_doc["_id"],
                        staff_code=s_doc["staffId"],
                    )
                db.staff_tasks.update_one({"_id": ObjectId(created_task.id)}, {"$set": update_fields})

    # ------------------------------------------------------------------
    # 2. Seed 50 Members covering EVERY GymFlow feature
    # ------------------------------------------------------------------
    members_created = 0
    memberships_created = 0
    transactions_created = 0
    reversals_created = 0
    notifications_created = 0

    for idx in range(1, 51):
        full_name = MEMBER_NAMES[idx - 1]
        phone = f"910000{idx:04d}"
        slug = full_name.lower().replace(" ", ".")
        email = f"{slug}.{idx}@example.com"
        demo_key = f"showcase_member_{idx:02d}"

        existing_member = db.members.find_one({"gymId": gym_oid, "phone": phone})
        if existing_member is not None:
            member_doc = existing_member
        else:
            # Attribute member registrations across Owner + Active Staff
            creator_auth = owner_auth if idx == 1 else staff_auths[(idx - 2) % len(staff_auths)]
            joining_offset = -180 if idx == 1 else -(idx % 45 + 1)
            joining_date = _shift_iso(today, joining_offset)
            dob = f"{1988 + (idx % 14):04d}-{(idx % 12) + 1:02d}-{(idx % 27) + 1:02d}"
            age = today.year - (1988 + (idx % 14))
            member_status = "INACTIVE" if idx in (48, 49, 50) else "ACTIVE"

            member_doc = repo.create_member(
                gym_oid,
                {
                    "fullName": full_name,
                    "phone": phone,
                    "email": email,
                    "age": age,
                    "dateOfBirth": dob,
                    "address": CITIES[(idx - 1) % len(CITIES)],
                    "emergencyContact": {
                        "name": f"Family of {full_name.split()[0]}",
                        "phone": f"989000{idx:04d}",
                        "relationship": "Spouse" if idx % 2 == 0 else "Parent",
                    },
                    "joiningDate": joining_date,
                    "status": member_status,
                    "profilePhotoUrl": None,
                    "notes": (
                        "[ALL-FEATURES SHOWCASE] Includes renewal history, freeze extension, partial + multi-method payments, reversal audit log, and email history."
                        if idx == 1
                        else f"[{SHOWCASE_TAG}] Member #{idx:02d}"
                    ),
                    "createdBy": ObjectId(creator_auth.user_id),
                    "isDemo": True,
                    "demoTag": SHOWCASE_TAG,
                    "demoKey": demo_key,
                },
            )
            members_created += 1

            actor_user = db.users.find_one({"_id": ObjectId(creator_auth.user_id)})
            actor_name = actor_user["name"] if actor_user else "Owner"
            matching_staff = db.staff.find_one({"gymId": gym_oid, "userId": ObjectId(creator_auth.user_id)})
            log_staff_activity(
                db,
                gym_id=gym_oid,
                actor_user_id=creator_auth.user_id,
                actor_name=actor_name,
                actor_role=creator_auth.role.value,
                action_type="MEMBER_ADDED",
                description=f"Registered member {full_name} ({member_doc['memberCode']}).",
                entity_type="MEMBER",
                entity_id=str(member_doc["_id"]),
                staff_record_id=matching_staff["_id"] if matching_staff else None,
                staff_code=matching_staff["staffId"] if matching_staff else None,
            )

        # ---- Flagship Member #1: EVERY feature on ONE member ----
        if idx == 1:
            ms1_key = "showcase_ms_01_hist"
            ms1 = db.memberships.find_one({"gymId": gym_oid, "memberId": member_doc["_id"], "demoKey": ms1_key})
            if ms1 is None:
                hist_start = _shift_iso(today, -180)
                hist_end = _shift_iso(today, -91)
                ms1 = repo.create_membership(
                    gym_oid,
                    {
                        "memberId": member_doc["_id"],
                        "planId": quarterly_plan["_id"],
                        "planName": quarterly_plan["name"],
                        "planType": quarterly_plan["planType"],
                        "startDate": hist_start,
                        "originalEndDate": hist_end,
                        "endDate": hist_end,
                        "paymentDueDate": _shift_iso(today, -173),
                        "status": MembershipStatus.EXPIRED.value,
                        "totalFrozenDays": 0,
                        "renewedFromMembershipId": None,
                        "totalFee": int(quarterly_plan["price"]),
                        "amountPaid": 0,
                        "remainingBalance": int(quarterly_plan["price"]),
                        "storedPaymentStatus": "PENDING",
                        "createdBy": ObjectId(staff_auths[0].user_id),
                        "isDemo": True,
                        "demoTag": SHOWCASE_TAG,
                        "demoKey": ms1_key,
                    },
                )
                memberships_created += 1
                ops._record_payment_core(
                    auth=staff_auths[0],
                    gym_oid=gym_oid,
                    member_doc=member_doc,
                    ms_doc=ms1,
                    amount=int(quarterly_plan["price"]),
                    method=PaymentMethod.BANK_TRANSFER,
                    payment_date=hist_start,
                    reference_id="NEFT-SHOW-01A",
                    notes="Historical Quarterly Pro full settlement before renewal",
                    idempotency_key=f"{gym_oid}:showcase:m01:ms1:p1",
                    is_demo=True,
                    demo_tag=SHOWCASE_TAG,
                )
                transactions_created += 1

            ms2_key = "showcase_ms_01_active"
            ms2 = db.memberships.find_one({"gymId": gym_oid, "memberId": member_doc["_id"], "demoKey": ms2_key})
            if ms2 is None:
                cur_start = _shift_iso(today, -90)
                orig_end = add_duration_iso(cur_start, int(yearly_plan["durationValue"]), DurationUnit(yearly_plan["durationUnit"]))
                extended_end = add_days_iso(orig_end, 7)  # 7 frozen days extended!
                ms2 = repo.create_membership(
                    gym_oid,
                    {
                        "memberId": member_doc["_id"],
                        "planId": yearly_plan["_id"],
                        "planName": yearly_plan["name"],
                        "planType": yearly_plan["planType"],
                        "startDate": cur_start,
                        "originalEndDate": orig_end,
                        "endDate": extended_end,
                        "paymentDueDate": _shift_iso(today, 14),
                        "status": MembershipStatus.ACTIVE.value,
                        "totalFrozenDays": 7,
                        "frozenAt": None,
                        "freezeReason": None,
                        "renewedFromMembershipId": ms1["_id"],
                        "totalFee": int(yearly_plan["price"]),  # ₹14,400
                        "amountPaid": 0,
                        "remainingBalance": int(yearly_plan["price"]),
                        "storedPaymentStatus": "PENDING",
                        "createdBy": ObjectId(staff_auths[0].user_id),
                        "isDemo": True,
                        "demoTag": SHOWCASE_TAG,
                        "demoKey": ms2_key,
                    },
                )
                memberships_created += 1

                # Multi-method payments + Reversal + Final Partial Balance (₹11,400 paid, ₹3,000 remaining)
                p_upi = ops._record_payment_core(
                    auth=staff_auths[0],
                    gym_oid=gym_oid,
                    member_doc=member_doc,
                    ms_doc=ms2,
                    amount=500000,  # ₹5,000 UPI
                    method=PaymentMethod.UPI,
                    payment_date=_shift_iso(today, -90),
                    reference_id="UPI-SHOW-01B",
                    notes="Annual Elite renewal booking installment",
                    idempotency_key=f"{gym_oid}:showcase:m01:ms2:p1",
                    is_demo=True,
                    demo_tag=SHOWCASE_TAG,
                )
                transactions_created += 1

                ms2 = repo.find_membership(gym_oid, str(ms2["_id"])) or ms2
                p_err = ops._record_payment_core(
                    auth=staff_auths[2],
                    gym_oid=gym_oid,
                    member_doc=member_doc,
                    ms_doc=ms2,
                    amount=300000,  # ₹3,000 entered twice -> reversed by Owner!
                    method=PaymentMethod.CASH,
                    payment_date=_shift_iso(today, -60),
                    reference_id="CASH-DUP-01",
                    notes="Duplicate cash entry (corrected via owner reversal)",
                    idempotency_key=f"{gym_oid}:showcase:m01:ms2:p_dup",
                    is_demo=True,
                    demo_tag=SHOWCASE_TAG,
                )
                transactions_created += 1

                # Owner reversal
                ops.reverse_payment(
                    owner_auth,
                    str(p_err["_id"]),
                    PaymentReversalRequest(reason="Duplicate cash receipt entry during shift handover"),
                )
                reversals_created += 1

                ms2 = repo.find_membership(gym_oid, str(ms2["_id"])) or ms2
                ops._record_payment_core(
                    auth=staff_auths[2],
                    gym_oid=gym_oid,
                    member_doc=member_doc,
                    ms_doc=ms2,
                    amount=440000,  # ₹4,400 Card
                    method=PaymentMethod.CARD,
                    payment_date=_shift_iso(today, -30),
                    reference_id="CARD-SHOW-01C",
                    notes="Second installment via Card",
                    idempotency_key=f"{gym_oid}:showcase:m01:ms2:p3",
                    is_demo=True,
                    demo_tag=SHOWCASE_TAG,
                )
                transactions_created += 1

                ms2 = repo.find_membership(gym_oid, str(ms2["_id"])) or ms2
                ops._record_payment_core(
                    auth=owner_auth,
                    gym_oid=gym_oid,
                    member_doc=member_doc,
                    ms_doc=ms2,
                    amount=200000,  # ₹2,000 Cash (total = ₹11,400 paid, ₹3,000 remaining)
                    method=PaymentMethod.CASH,
                    payment_date=_shift_iso(today, -5),
                    reference_id="CASH-SHOW-01D",
                    notes="Third installment via Cash (₹3,000 remaining)",
                    idempotency_key=f"{gym_oid}:showcase:m01:ms2:p4",
                    is_demo=True,
                    demo_tag=SHOWCASE_TAG,
                )
                transactions_created += 1

                # Activity logs for renewal & email sent
                s0_doc = staff_docs_by_key["showcase_staff_1"]
                log_staff_activity(
                    db,
                    gym_id=gym_oid,
                    actor_user_id=str(staff_auths[0].user_id),
                    actor_name=s0_doc["fullName"],
                    actor_role="STAFF",
                    action_type="MEMBERSHIP_RENEWED",
                    description=f"Renewed Annual Elite for {full_name} ({member_doc['memberCode']}).",
                    entity_type="MEMBERSHIP",
                    entity_id=str(ms2["_id"]),
                    staff_record_id=s0_doc["_id"],
                    staff_code=s0_doc["staffId"],
                )
                log_staff_activity(
                    db,
                    gym_id=gym_oid,
                    actor_user_id=str(staff_auths[0].user_id),
                    actor_name=s0_doc["fullName"],
                    actor_role="STAFF",
                    action_type="EXPIRY_EMAIL_SENT",
                    description=f"Sent renewal & billing confirmation email to {full_name}.",
                    entity_type="NOTIFICATION",
                    entity_id=member_doc["memberCode"],
                    staff_record_id=s0_doc["_id"],
                    staff_code=s0_doc["staffId"],
                )
            continue

        # ---- Members #2 .. #50: Comprehensive coverage across all plans, expiry tabs, freeze, renewals, payments ----
        ms_key = f"showcase_ms_{idx:02d}"
        if db.memberships.find_one({"gymId": gym_oid, "memberId": member_doc["_id"], "demoKey": ms_key}) is not None:
            continue

        plan_doc = ordered_plans[(idx - 2) % len(ordered_plans)]
        total_fee = int(plan_doc["price"])
        staff_ctx = staff_auths[(idx - 2) % len(staff_auths)]
        staff_rec = db.staff.find_one({"gymId": gym_oid, "userId": ObjectId(staff_ctx.user_id)})

        # Membership status buckets:
        # 2..7   -> Expiring in 2-3 days (6 members)
        # 8..11  -> Expiring Tomorrow (4 members)
        # 12..18 -> Expired (7 members)
        # 19..22 -> Frozen (4 members)
        # 23..50 -> Active (28 members, including 4 renewals & 3 inactive profiles with completed plans)
        ms_status = MembershipStatus.ACTIVE.value
        frozen_at = None
        freeze_reason = None
        total_frozen_days = 0
        renewed_from_id = None

        if 2 <= idx <= 7:
            days_left = 2 if idx % 2 == 0 else 3
            end_date = _shift_iso(today, days_left)
            start_date = _shift_iso(today, days_left - 30)
            orig_end = end_date
        elif 8 <= idx <= 11:
            end_date = _shift_iso(today, 1)
            start_date = _shift_iso(today, -29)
            orig_end = end_date
        elif 12 <= idx <= 18:
            end_date = _shift_iso(today, -(idx - 10))
            start_date = _shift_iso(today, -(idx + 20))
            orig_end = end_date
            ms_status = MembershipStatus.EXPIRED.value
        elif 19 <= idx <= 22:
            start_date = _shift_iso(today, -20)
            end_date = add_duration_iso(start_date, int(plan_doc["durationValue"]), DurationUnit(plan_doc["durationUnit"]))
            orig_end = end_date
            ms_status = MembershipStatus.FROZEN.value
            frozen_at = _shift_iso(today, -3)
            freeze_reason = ["Business travel out of city", "Medical recovery", "Exam preparation break", "Family vacation"][idx - 19]
        else:
            start_date = _shift_iso(today, -((idx % 12) + 1))
            orig_end = add_duration_iso(start_date, int(plan_doc["durationValue"]), DurationUnit(plan_doc["durationUnit"]))
            if idx in (23, 24, 25, 26):
                # Add a prior historical plan so these 4 members show renewal chain too
                hist_s = _shift_iso(today, -65)
                hist_e = _shift_iso(today, -35)
                prior_ms = repo.create_membership(
                    gym_oid,
                    {
                        "memberId": member_doc["_id"],
                        "planId": monthly_plan["_id"],
                        "planName": monthly_plan["name"],
                        "planType": monthly_plan["planType"],
                        "startDate": hist_s,
                        "originalEndDate": hist_e,
                        "endDate": hist_e,
                        "paymentDueDate": hist_s,
                        "status": MembershipStatus.EXPIRED.value,
                        "totalFrozenDays": 0,
                        "renewedFromMembershipId": None,
                        "totalFee": int(monthly_plan["price"]),
                        "amountPaid": 0,
                        "remainingBalance": int(monthly_plan["price"]),
                        "storedPaymentStatus": "PENDING",
                        "createdBy": ObjectId(staff_ctx.user_id),
                        "isDemo": True,
                        "demoTag": SHOWCASE_TAG,
                        "demoKey": f"{ms_key}_prior",
                    },
                )
                memberships_created += 1
                ops._record_payment_core(
                    auth=staff_ctx,
                    gym_oid=gym_oid,
                    member_doc=member_doc,
                    ms_doc=prior_ms,
                    amount=int(monthly_plan["price"]),
                    method=PaymentMethod.UPI,
                    payment_date=hist_s,
                    reference_id=f"UPI-PRIOR-{idx:02d}",
                    notes="Prior monthly plan before renewal",
                    idempotency_key=f"{gym_oid}:showcase:m{idx:02d}:prior",
                    is_demo=True,
                    demo_tag=SHOWCASE_TAG,
                )
                transactions_created += 1
                renewed_from_id = prior_ms["_id"]
            if idx in (27, 28):
                total_frozen_days = 5
                end_date = add_days_iso(orig_end, 5)
            else:
                end_date = orig_end

        # Payment status buckets across the 49 members:
        # idx % 7 == 0 -> OVERDUE (past due date, 0 or partial paid)
        # idx % 7 == 1 -> PENDING (future due date, 0 paid)
        # idx % 7 in (2, 3) -> PARTIALLY_PAID (1 or 2 installments)
        # idx % 7 in (4, 5, 6) -> PAID (full or multi-installment)
        bucket = idx % 7
        methods = [PaymentMethod.UPI, PaymentMethod.CASH, PaymentMethod.CARD, PaymentMethod.BANK_TRANSFER]
        primary_method = methods[idx % len(methods)]
        secondary_method = methods[(idx + 1) % len(methods)]

        if bucket == 0:
            # OVERDUE
            due_date = _shift_iso(today, -((idx % 6) + 2))
            txns = (
                [{"amount": total_fee // 3, "method": primary_method, "date": start_date}]
                if idx % 2 == 0
                else []
            )
        elif bucket == 1:
            # PENDING
            due_date = _shift_iso(today, 7)
            txns = []
        elif bucket in (2, 3):
            # PARTIALLY_PAID
            due_date = _shift_iso(today, 10)
            txns = [{"amount": total_fee // 2, "method": primary_method, "date": start_date}]
        else:
            # PAID
            due_date = _shift_iso(today, 5)
            if idx % 2 == 0:
                txns = [{"amount": total_fee, "method": primary_method, "date": start_date}]
            else:
                first = total_fee // 2
                txns = [
                    {"amount": first, "method": primary_method, "date": start_date},
                    {"amount": total_fee - first, "method": secondary_method, "date": today.isoformat()},
                ]

        ms_doc = repo.create_membership(
            gym_oid,
            {
                "memberId": member_doc["_id"],
                "planId": plan_doc["_id"],
                "planName": plan_doc["name"],
                "planType": plan_doc["planType"],
                "startDate": start_date,
                "originalEndDate": orig_end,
                "endDate": end_date,
                "paymentDueDate": due_date,
                "status": ms_status,
                "totalFrozenDays": total_frozen_days,
                "frozenAt": frozen_at,
                "freezeReason": freeze_reason,
                "renewedFromMembershipId": renewed_from_id,
                "totalFee": total_fee,
                "amountPaid": 0,
                "remainingBalance": total_fee,
                "storedPaymentStatus": derive_payment_status(total_fee, 0, due_date).value,
                "createdBy": ObjectId(staff_ctx.user_id),
                "isDemo": True,
                "demoTag": SHOWCASE_TAG,
                "demoKey": ms_key,
            },
        )
        memberships_created += 1

        for t_idx, tx in enumerate(txns, start=1):
            ops._record_payment_core(
                auth=staff_ctx,
                gym_oid=gym_oid,
                member_doc=member_doc,
                ms_doc=ms_doc,
                amount=int(tx["amount"]),
                method=tx["method"],
                payment_date=tx["date"],
                reference_id=f"{tx['method'].value[:3]}-S{idx:02d}-{t_idx}",
                notes=f"Installment {t_idx} for {plan_doc['name']}",
                idempotency_key=f"{gym_oid}:showcase:m{idx:02d}:t{t_idx}",
                is_demo=True,
                demo_tag=SHOWCASE_TAG,
            )
            transactions_created += 1
            refreshed = repo.find_membership(gym_oid, str(ms_doc["_id"]))
            if refreshed is not None:
                ms_doc = refreshed

        if 2 <= idx <= 11 and idx % 3 == 0 and staff_rec is not None:
            log_staff_activity(
                db,
                gym_id=gym_oid,
                actor_user_id=str(staff_ctx.user_id),
                actor_name=staff_rec["fullName"],
                actor_role="STAFF",
                action_type="EXPIRY_EMAIL_SENT",
                description=f"Sent expiry reminder email to {full_name} ({member_doc['memberCode']}).",
                entity_type="NOTIFICATION",
                entity_id=member_doc["memberCode"],
                staff_record_id=staff_rec["_id"],
                staff_code=staff_rec["staffId"],
            )

    # Also seed sample notification_logs entries so email scheduler history stays realistic
    sample_notifs = [
        ("WELCOME", "showcase_m01_welcome", MEMBER_NAMES[0], f"{MEMBER_NAMES[0].lower().replace(' ', '.')}.1@example.com"),
        ("EXPIRY_2_DAY", "showcase_m02_exp2d", MEMBER_NAMES[1], f"{MEMBER_NAMES[1].lower().replace(' ', '.')}.2@example.com"),
        ("EXPIRY_DAY", "showcase_m08_expday", MEMBER_NAMES[7], f"{MEMBER_NAMES[7].lower().replace(' ', '.')}.8@example.com"),
        ("PENDING_FEE", "showcase_m07_pending", MEMBER_NAMES[6], f"{MEMBER_NAMES[6].lower().replace(' ', '.')}.7@example.com"),
    ]
    for ntype, dkey, mname, rec_email in sample_notifs:
        if db.notification_logs.find_one({"gymId": gym_oid, "dedupeKey": dkey}) is None:
            db.notification_logs.insert_one(
                {
                    "_id": ObjectId(),
                    "gymId": gym_oid,
                    "dedupeKey": dkey,
                    "notificationType": ntype,
                    "memberName": mname,
                    "recipientEmail": rec_email,
                    "status": "SENT",
                    "attemptCount": 1,
                    "sentAt": now,
                    "isDemo": True,
                    "demoTag": SHOWCASE_TAG,
                }
            )
            notifications_created += 1

    return {
        "gymId": str(gym_oid),
        "gymName": gym_doc.get("name"),
        "staffCreated": staff_created,
        "tasksCreated": tasks_created,
        "membersCreated": members_created,
        "membershipsCreated": memberships_created,
        "transactionsCreated": transactions_created,
        "reversalsCreated": reversals_created,
        "notificationsCreated": notifications_created,
    }
