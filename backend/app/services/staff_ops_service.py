from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import secrets
from typing import Any, Dict, List, Literal, Optional
from bson import ObjectId
from fastapi import HTTPException, status
from pymongo import DESCENDING
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError
from app.deps.auth import AuthContext
from app.repositories.auth_repository import AuthRepository
from app.repositories.staff_repository import StaffRepository
from app.schemas.common import (
    PaymentDirection,
    PaymentMethod,
    SalaryType,
    TaskPriority,
    TaskStatus,
    UserRole,
)
from app.schemas.staff import (
    StaffActivityLogResponse,
    StaffModuleSummaryResponse,
    StaffMonthlySalarySummaryResponse,
    StaffPerformanceItemResponse,
    StaffSalaryConfigRequest,
    StaffSalaryOverviewResponse,
    StaffSalaryPaymentRequest,
    StaffSalaryPaymentResponse,
    StaffTaskCreateRequest,
    StaffTaskProgressRequest,
    StaffTaskResponse,
    StaffTaskUpdateRequest,
)
from app.services.activity_logger import log_staff_activity
from app.services.receipt_service import generate_salary_slip_pdf


def _iso(dt: Any) -> str:
    if isinstance(dt, datetime):
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    return str(dt or "")


def _today_iso() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def _current_month_iso() -> str:
    return datetime.now(timezone.utc).date().isoformat()[:7]


def _derive_task_status(raw_status: str, due_date: str) -> TaskStatus:
    if raw_status == TaskStatus.COMPLETED.value:
        return TaskStatus.COMPLETED
    if due_date and due_date < _today_iso():
        return TaskStatus.OVERDUE
    if raw_status == TaskStatus.IN_PROGRESS.value:
        return TaskStatus.IN_PROGRESS
    return TaskStatus.PENDING


def _compute_gross_pay(
    salary_type: SalaryType,
    base_salary: int,
    hourly_rate: int,
    hours_worked: Decimal,
) -> int:
    if salary_type == SalaryType.HOURLY:
        gross_dec = (Decimal(str(hourly_rate)) * hours_worked).quantize(
            Decimal("1"), rounding=ROUND_HALF_UP
        )
        return max(0, int(gross_dec))
    return max(0, int(base_salary))


def _serialize_task(doc: Dict[str, Any]) -> StaffTaskResponse:
    derived = _derive_task_status(doc.get("status", TaskStatus.PENDING.value), doc.get("dueDate", ""))
    return StaffTaskResponse(
        id=str(doc["_id"]),
        gymId=str(doc["gymId"]),
        title=doc["title"],
        description=doc.get("description", ""),
        assignedStaffRecordId=str(doc["assignedStaffRecordId"]),
        assignedStaffId=doc.get("assignedStaffId", ""),
        assignedStaffName=doc.get("assignedStaffName", ""),
        assignedStaffDesignation=doc.get("assignedStaffDesignation", ""),
        priority=TaskPriority(doc.get("priority", TaskPriority.MEDIUM.value)),
        dueDate=doc["dueDate"],
        status=derived,
        completionNotes=doc.get("completionNotes"),
        completedAt=_iso(doc.get("completedAt")) if doc.get("completedAt") else None,
        completedByName=doc.get("completedByName"),
        createdByName=doc.get("createdByName", "Owner"),
        createdAt=_iso(doc.get("createdAt")),
        updatedAt=_iso(doc.get("updatedAt")),
    )


def _serialize_salary_payment(doc: Dict[str, Any]) -> StaffSalaryPaymentResponse:
    return StaffSalaryPaymentResponse(
        id=str(doc["_id"]),
        gymId=str(doc["gymId"]),
        paymentId=doc["paymentId"],
        slipNumber=doc["slipNumber"],
        staffRecordId=str(doc["staffRecordId"]),
        staffId=doc["staffId"],
        staffName=doc["staffName"],
        designation=doc.get("designation", ""),
        salaryMonth=doc["salaryMonth"],
        salaryType=SalaryType(doc.get("salaryType", SalaryType.MONTHLY.value)),
        baseAmount=int(doc["baseAmount"]),
        bonus=int(doc.get("bonus", 0)),
        deduction=int(doc.get("deduction", 0)),
        netPayable=int(doc["netPayable"]),
        previouslyPaid=int(doc["previouslyPaid"]),
        amount=int(doc["amount"]),
        remainingAfter=int(doc["remainingAfter"]),
        paymentDate=doc["paymentDate"],
        method=PaymentMethod(doc["method"]),
        referenceId=doc.get("referenceId"),
        notes=doc.get("notes"),
        recordedByUserId=str(doc["recordedByUserId"]),
        recordedByName=doc.get("recordedByName", "Owner"),
        createdAt=_iso(doc.get("createdAt")),
    )


class StaffOpsService:
    """Tasks, Decimal-safe salary ledger, performance analytics, and immutable staff activity logs."""

    def __init__(self, db: Database) -> None:
        self.db = db
        self.staff_repo = StaffRepository(db)
        self.auth_repo = AuthRepository(db)

    def _actor_meta(self, auth: AuthContext) -> tuple[str, str]:
        user_doc = self.auth_repo.find_user_by_id(auth.user_id)
        return (user_doc["name"] if user_doc else "User"), auth.role.value

    def _resolve_staff_for_auth(self, gym_oid: ObjectId, auth: AuthContext) -> Optional[Dict[str, Any]]:
        try:
            user_oid = ObjectId(auth.user_id)
        except Exception:
            return None
        return self.db.staff.find_one({"gymId": gym_oid, "userId": user_oid})

    # ---- Summary Cards ----
    def get_summary_cards(
        self, auth: AuthContext, salary_month: Optional[str] = None
    ) -> StaffModuleSummaryResponse:
        gym_oid = ObjectId(auth.gym_id)
        staff_docs = self.staff_repo.list_staff_for_gym(gym_oid)
        total_staff = len(staff_docs)
        active_staff = sum(1 for s in staff_docs if s.get("isActive", False))

        tasks = list(self.db.staff_tasks.find({"gymId": gym_oid}))
        if auth.role != UserRole.OWNER:
            caller_staff = self._resolve_staff_for_auth(gym_oid, auth)
            caller_sid = caller_staff["_id"] if caller_staff else None
            tasks = [t for t in tasks if t.get("assignedStaffRecordId") == caller_sid]

        pending_tasks = 0
        completed_tasks = 0
        overdue_tasks = 0
        for t in tasks:
            eff = _derive_task_status(t.get("status", "PENDING"), t.get("dueDate", ""))
            if eff == TaskStatus.COMPLETED:
                completed_tasks += 1
            elif eff == TaskStatus.OVERDUE:
                overdue_tasks += 1
                pending_tasks += 1
            else:
                pending_tasks += 1

        total_payable: Optional[int] = None
        if auth.role == UserRole.OWNER:
            target_month = salary_month or _current_month_iso()
            overview = self.get_salary_overview(auth, target_month)
            total_payable = overview.totalRemaining

        return StaffModuleSummaryResponse(
            totalStaff=total_staff,
            activeStaff=active_staff,
            pendingTasks=pending_tasks,
            completedTasks=completed_tasks,
            overdueTasks=overdue_tasks,
            totalSalaryPayableThisMonth=total_payable,
        )

    # ---- Task Management ----
    def list_tasks(
        self,
        auth: AuthContext,
        *,
        staff_record_id: Optional[str] = None,
        status_filter: Optional[str] = None,
        priority_filter: Optional[str] = None,
        due_before: Optional[str] = None,
        due_after: Optional[str] = None,
        search: Optional[str] = None,
    ) -> List[StaffTaskResponse]:
        gym_oid = ObjectId(auth.gym_id)
        docs = list(self.db.staff_tasks.find({"gymId": gym_oid}).sort("createdAt", DESCENDING))

        if auth.role != UserRole.OWNER:
            caller_staff = self._resolve_staff_for_auth(gym_oid, auth)
            caller_sid = caller_staff["_id"] if caller_staff else None
            docs = [d for d in docs if d.get("assignedStaffRecordId") == caller_sid]
        elif staff_record_id and staff_record_id != "ALL":
            docs = [d for d in docs if str(d.get("assignedStaffRecordId")) == staff_record_id]

        q = (search or "").strip().lower()
        results: List[StaffTaskResponse] = []
        for d in docs:
            item = _serialize_task(d)
            if status_filter and status_filter != "ALL" and item.status.value != status_filter:
                continue
            if priority_filter and priority_filter != "ALL" and item.priority.value != priority_filter:
                continue
            if due_after and item.dueDate < due_after:
                continue
            if due_before and item.dueDate > due_before:
                continue
            if q:
                hay = f"{item.title} {item.description} {item.assignedStaffName} {item.assignedStaffId}".lower()
                if q not in hay:
                    continue
            results.append(item)
        return results

    def create_task(self, auth: AuthContext, payload: StaffTaskCreateRequest) -> StaffTaskResponse:
        gym_oid = ObjectId(auth.gym_id)
        staff_doc = self.staff_repo.find_staff_by_id_in_gym(gym_oid, payload.assignedStaffRecordId)
        if staff_doc is None:
            raise HTTPException(status_code=404, detail={"code": "STAFF_NOT_FOUND", "message": "Assigned staff member not found."})

        actor_name, actor_role = self._actor_meta(auth)
        now = datetime.now(timezone.utc)
        doc: Dict[str, Any] = {
            "_id": ObjectId(),
            "gymId": gym_oid,
            "title": payload.title,
            "description": payload.description,
            "assignedStaffRecordId": staff_doc["_id"],
            "assignedStaffId": staff_doc["staffId"],
            "assignedStaffName": staff_doc["fullName"],
            "assignedStaffDesignation": staff_doc.get("designation", ""),
            "priority": payload.priority.value,
            "dueDate": payload.dueDate,
            "status": TaskStatus.PENDING.value,
            "completionNotes": None,
            "completedAt": None,
            "completedByName": None,
            "createdByUserId": ObjectId(auth.user_id),
            "createdByName": actor_name,
            "createdAt": now,
            "updatedAt": now,
        }
        self.db.staff_tasks.insert_one(doc)
        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action_type="TASK_CREATED",
            description=f"Assigned task '{payload.title}' ({payload.priority.value}) to {staff_doc['fullName']} due {payload.dueDate}.",
            entity_type="TASK",
            entity_id=str(doc["_id"]),
            staff_record_id=staff_doc["_id"],
            staff_code=staff_doc["staffId"],
        )
        return _serialize_task(doc)

    def update_task(
        self, auth: AuthContext, task_id: str, payload: StaffTaskUpdateRequest
    ) -> StaffTaskResponse:
        gym_oid = ObjectId(auth.gym_id)
        task_oid = StaffRepository._to_object_id(task_id)
        task_doc = self.db.staff_tasks.find_one({"_id": task_oid, "gymId": gym_oid}) if task_oid else None
        if task_doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Task not found."})

        actor_name, actor_role = self._actor_meta(auth)
        now = datetime.now(timezone.utc)
        updates: Dict[str, Any] = {"updatedAt": now}
        changes: List[str] = []

        if payload.title is not None:
            updates["title"] = payload.title.strip()
        if payload.description is not None:
            updates["description"] = payload.description.strip()
        if payload.priority is not None:
            updates["priority"] = payload.priority.value
        if payload.dueDate is not None:
            updates["dueDate"] = payload.dueDate
        if payload.completionNotes is not None:
            updates["completionNotes"] = payload.completionNotes.strip() or None

        target_staff_oid = task_doc["assignedStaffRecordId"]
        target_staff_code = task_doc.get("assignedStaffId")
        if payload.assignedStaffRecordId is not None and payload.assignedStaffRecordId != str(task_doc["assignedStaffRecordId"]):
            staff_doc = self.staff_repo.find_staff_by_id_in_gym(gym_oid, payload.assignedStaffRecordId)
            if staff_doc is None:
                raise HTTPException(status_code=404, detail={"code": "STAFF_NOT_FOUND", "message": "Reassigned staff member not found."})
            updates["assignedStaffRecordId"] = staff_doc["_id"]
            updates["assignedStaffId"] = staff_doc["staffId"]
            updates["assignedStaffName"] = staff_doc["fullName"]
            updates["assignedStaffDesignation"] = staff_doc.get("designation", "")
            target_staff_oid = staff_doc["_id"]
            target_staff_code = staff_doc["staffId"]
            changes.append(f"reassigned to {staff_doc['fullName']}")

        action_type = "TASK_UPDATED"
        if payload.status is not None and payload.status != task_doc.get("status"):
            updates["status"] = payload.status
            if payload.status == TaskStatus.COMPLETED.value:
                updates["completedAt"] = now
                updates["completedByName"] = actor_name
                action_type = "TASK_COMPLETED"
                changes.append("marked Completed")
            else:
                updates["completedAt"] = None
                updates["completedByName"] = None
                action_type = "TASK_STATUS_CHANGED"
                changes.append(f"status changed to {payload.status}")

        self.db.staff_tasks.update_one({"_id": task_doc["_id"], "gymId": gym_oid}, {"$set": updates})
        updated = self.db.staff_tasks.find_one({"_id": task_doc["_id"], "gymId": gym_oid})
        assert updated is not None

        desc = f"Updated task '{updated['title']}'" + (f" ({', '.join(changes)})" if changes else "") + "."
        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action_type=action_type,
            description=desc,
            entity_type="TASK",
            entity_id=str(updated["_id"]),
            staff_record_id=target_staff_oid,
            staff_code=target_staff_code,
        )
        return _serialize_task(updated)

    def update_task_progress(
        self, auth: AuthContext, task_id: str, payload: StaffTaskProgressRequest
    ) -> StaffTaskResponse:
        gym_oid = ObjectId(auth.gym_id)
        task_oid = StaffRepository._to_object_id(task_id)
        task_doc = self.db.staff_tasks.find_one({"_id": task_oid, "gymId": gym_oid}) if task_oid else None
        if task_doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Task not found."})

        if auth.role != UserRole.OWNER:
            caller_staff = self._resolve_staff_for_auth(gym_oid, auth)
            if caller_staff is None or task_doc.get("assignedStaffRecordId") != caller_staff["_id"]:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail={"code": "FORBIDDEN", "message": "You can only update progress on tasks assigned to you."},
                )

        actor_name, actor_role = self._actor_meta(auth)
        now = datetime.now(timezone.utc)
        updates: Dict[str, Any] = {
            "status": payload.status,
            "updatedAt": now,
        }
        if payload.completionNotes is not None:
            updates["completionNotes"] = payload.completionNotes.strip() or None
        if payload.status == TaskStatus.COMPLETED.value:
            updates["completedAt"] = now
            updates["completedByName"] = actor_name
            action_type = "TASK_COMPLETED"
            desc = f"Completed task '{task_doc['title']}'."
        else:
            updates["completedAt"] = None
            updates["completedByName"] = None
            action_type = "TASK_STATUS_CHANGED"
            desc = f"Updated task '{task_doc['title']}' status to {payload.status}."

        self.db.staff_tasks.update_one({"_id": task_doc["_id"], "gymId": gym_oid}, {"$set": updates})
        updated = self.db.staff_tasks.find_one({"_id": task_doc["_id"], "gymId": gym_oid})
        assert updated is not None

        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action_type=action_type,
            description=desc,
            entity_type="TASK",
            entity_id=str(updated["_id"]),
            staff_record_id=updated["assignedStaffRecordId"],
            staff_code=updated.get("assignedStaffId"),
        )
        return _serialize_task(updated)

    def delete_task(self, auth: AuthContext, task_id: str) -> None:
        gym_oid = ObjectId(auth.gym_id)
        task_oid = StaffRepository._to_object_id(task_id)
        task_doc = self.db.staff_tasks.find_one({"_id": task_oid, "gymId": gym_oid}) if task_oid else None
        if task_doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Task not found."})
        self.db.staff_tasks.delete_one({"_id": task_doc["_id"], "gymId": gym_oid})

    # ---- Salary Management (Owner Only) ----
    def _effective_salary_config(
        self, gym_oid: ObjectId, staff_doc: Dict[str, Any], salary_month: str
    ) -> Dict[str, Any]:
        cfg = self.db.staff_salary_configs.find_one(
            {
                "gymId": gym_oid,
                "staffRecordId": staff_doc["_id"],
                "salaryMonth": salary_month,
            }
        )
        if cfg is not None:
            return cfg
        return {
            "salaryType": staff_doc.get("salaryType") or SalaryType.MONTHLY.value,
            "baseSalary": int(staff_doc.get("baseSalary", 0)),
            "hourlyRate": int(staff_doc.get("hourlyRate", 0)),
            "hoursWorked": "0",
            "bonus": 0,
            "deduction": 0,
            "notes": None,
        }

    def set_monthly_salary_config(
        self,
        auth: AuthContext,
        staff_record_id: str,
        payload: StaffSalaryConfigRequest,
    ) -> StaffMonthlySalarySummaryResponse:
        gym_oid = ObjectId(auth.gym_id)
        staff_doc = self.staff_repo.find_staff_by_id_in_gym(gym_oid, staff_record_id)
        if staff_doc is None:
            raise HTTPException(status_code=404, detail={"code": "STAFF_NOT_FOUND", "message": "Staff member not found."})

        now = datetime.now(timezone.utc)
        hours_str = str(payload.hoursWorked.normalize())
        gross_pay = _compute_gross_pay(
            payload.salaryType,
            payload.baseSalary,
            payload.hourlyRate,
            payload.hoursWorked,
        )
        net_payable = max(0, gross_pay + payload.bonus - payload.deduction)

        existing = self.db.staff_salary_configs.find_one(
            {
                "gymId": gym_oid,
                "staffRecordId": staff_doc["_id"],
                "salaryMonth": payload.salaryMonth,
            }
        )
        fields = {
            "salaryType": payload.salaryType.value,
            "baseSalary": int(payload.baseSalary),
            "hourlyRate": int(payload.hourlyRate),
            "hoursWorked": hours_str,
            "bonus": int(payload.bonus),
            "deduction": int(payload.deduction),
            "notes": payload.notes.strip() if payload.notes else None,
            "updatedAt": now,
        }
        if existing is None:
            self.db.staff_salary_configs.insert_one(
                {
                    "_id": ObjectId(),
                    "gymId": gym_oid,
                    "staffRecordId": staff_doc["_id"],
                    "salaryMonth": payload.salaryMonth,
                    **fields,
                    "createdAt": now,
                }
            )
        else:
            self.db.staff_salary_configs.update_one(
                {"_id": existing["_id"], "gymId": gym_oid},
                {"$set": fields},
            )

        # Keep default salary profile on staff record synced too
        self.db.staff.update_one(
            {"_id": staff_doc["_id"], "gymId": gym_oid},
            {
                "$set": {
                    "salaryType": payload.salaryType.value,
                    "baseSalary": int(payload.baseSalary),
                    "hourlyRate": int(payload.hourlyRate),
                    "updatedAt": now,
                }
            },
        )

        actor_name, actor_role = self._actor_meta(auth)
        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action_type="SALARY_CONFIG_UPDATED",
            description=f"Set {payload.salaryMonth} salary config for {staff_doc['fullName']} (Net Payable: {net_payable / 100:,.0f}).",
            entity_type="SALARY",
            entity_id=str(staff_doc["_id"]),
            staff_record_id=staff_doc["_id"],
            staff_code=staff_doc["staffId"],
        )
        overview = self.get_salary_overview(auth, payload.salaryMonth)
        return next(s for s in overview.summaries if s.staffRecordId == str(staff_doc["_id"]))

    def get_salary_overview(
        self, auth: AuthContext, salary_month: Optional[str] = None
    ) -> StaffSalaryOverviewResponse:
        gym_oid = ObjectId(auth.gym_id)
        target_month = salary_month or _current_month_iso()
        staff_docs = self.staff_repo.list_staff_for_gym(gym_oid)
        all_payments = list(
            self.db.staff_salary_payments.find(
                {"gymId": gym_oid, "salaryMonth": target_month}
            ).sort("createdAt", DESCENDING)
        )

        paid_by_staff: Dict[str, int] = {}
        for p in all_payments:
            sid = str(p["staffRecordId"])
            paid_by_staff[sid] = paid_by_staff.get(sid, 0) + int(p["amount"])

        summaries: List[StaffMonthlySalarySummaryResponse] = []
        total_net = 0
        total_paid = 0
        total_remaining = 0

        for s in staff_docs:
            cfg = self._effective_salary_config(gym_oid, s, target_month)
            s_type = SalaryType(cfg.get("salaryType", SalaryType.MONTHLY.value))
            base_sal = int(cfg.get("baseSalary", 0))
            hr_rate = int(cfg.get("hourlyRate", 0))
            hrs_dec = Decimal(str(cfg.get("hoursWorked", "0") or "0"))
            gross = _compute_gross_pay(s_type, base_sal, hr_rate, hrs_dec)
            bonus = int(cfg.get("bonus", 0))
            deduction = int(cfg.get("deduction", 0))
            net_payable = max(0, gross + bonus - deduction)
            sid_str = str(s["_id"])
            paid = paid_by_staff.get(sid_str, 0)
            rem = max(0, net_payable - paid)

            if net_payable == 0 or paid >= net_payable:
                sal_status: Literal["PAID", "PARTIAL", "PENDING"] = "PAID"
            elif paid > 0:
                sal_status = "PARTIAL"
            else:
                sal_status = "PENDING"

            total_net += net_payable
            total_paid += paid
            total_remaining += rem

            summaries.append(
                StaffMonthlySalarySummaryResponse(
                    staffRecordId=sid_str,
                    staffId=s["staffId"],
                    fullName=s["fullName"],
                    designation=s.get("designation", ""),
                    joiningDate=s.get("joiningDate"),
                    profilePhotoUrl=s.get("profilePhotoUrl"),
                    isActive=bool(s.get("isActive", False)),
                    salaryMonth=target_month,
                    salaryType=s_type,
                    baseSalary=base_sal,
                    hourlyRate=hr_rate,
                    hoursWorked=str(hrs_dec.normalize()),
                    grossPay=gross,
                    bonus=bonus,
                    deduction=deduction,
                    netPayable=net_payable,
                    alreadyPaid=paid,
                    remainingPayable=rem,
                    salaryStatus=sal_status,
                    notes=cfg.get("notes"),
                )
            )

        return StaffSalaryOverviewResponse(
            salaryMonth=target_month,
            totalNetPayable=total_net,
            totalPaid=total_paid,
            totalRemaining=total_remaining,
            summaries=summaries,
            payments=[_serialize_salary_payment(p) for p in all_payments],
        )

    def _generate_unique_salary_ids(self, gym_oid: ObjectId) -> tuple[str, str]:
        date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        for _ in range(15):
            suffix = "".join(secrets.choice(alphabet) for _ in range(6))
            pay_id = f"SAL-{date_part}-{suffix}"
            slip_no = f"SLP-{date_part}-{suffix}"
            if self.db.staff_salary_payments.find_one({"gymId": gym_oid, "paymentId": pay_id}) is None:
                return pay_id, slip_no
        raise RuntimeError("Failed to generate unique salary payment ID.")

    def record_salary_payment(
        self, auth: AuthContext, payload: StaffSalaryPaymentRequest
    ) -> StaffSalaryPaymentResponse:
        gym_oid = ObjectId(auth.gym_id)
        if payload.idempotencyKey:
            existing = self.db.staff_salary_payments.find_one(
                {"gymId": gym_oid, "idempotencyKey": payload.idempotencyKey}
            )
            if existing is not None:
                return _serialize_salary_payment(existing)

        staff_doc = self.staff_repo.find_staff_by_id_in_gym(gym_oid, payload.staffRecordId)
        if staff_doc is None:
            raise HTTPException(status_code=404, detail={"code": "STAFF_NOT_FOUND", "message": "Staff member not found."})

        cfg = self._effective_salary_config(gym_oid, staff_doc, payload.salaryMonth)
        s_type = SalaryType(cfg.get("salaryType", SalaryType.MONTHLY.value))
        base_sal = int(cfg.get("baseSalary", 0))
        hr_rate = int(cfg.get("hourlyRate", 0))
        hrs_dec = Decimal(str(cfg.get("hoursWorked", "0") or "0"))
        gross = _compute_gross_pay(s_type, base_sal, hr_rate, hrs_dec)
        bonus = int(cfg.get("bonus", 0))
        deduction = int(cfg.get("deduction", 0))
        net_payable = max(0, gross + bonus - deduction)

        existing_payments = list(
            self.db.staff_salary_payments.find(
                {
                    "gymId": gym_oid,
                    "staffRecordId": staff_doc["_id"],
                    "salaryMonth": payload.salaryMonth,
                }
            )
        )
        prev_paid = sum(int(p["amount"]) for p in existing_payments)
        remaining_before = max(0, net_payable - prev_paid)
        if remaining_before == 0:
            raise HTTPException(
                status_code=400,
                detail={"code": "SALARY_ALREADY_SETTLED", "message": "Net payable salary for this month is already settled."},
            )
        if payload.amount > remaining_before:
            raise HTTPException(
                status_code=400,
                detail={"code": "EXCEEDS_SALARY_BALANCE", "message": "Salary payment cannot exceed remaining payable balance."},
            )

        remaining_after = max(0, remaining_before - payload.amount)
        actor_name, actor_role = self._actor_meta(auth)
        pay_id, slip_no = self._generate_unique_salary_ids(gym_oid)
        now = datetime.now(timezone.utc)

        doc: Dict[str, Any] = {
            "_id": ObjectId(),
            "gymId": gym_oid,
            "paymentId": pay_id,
            "slipNumber": slip_no,
            "staffRecordId": staff_doc["_id"],
            "staffId": staff_doc["staffId"],
            "staffName": staff_doc["fullName"],
            "designation": staff_doc.get("designation", ""),
            "salaryMonth": payload.salaryMonth,
            "salaryType": s_type.value,
            "baseAmount": gross,
            "bonus": bonus,
            "deduction": deduction,
            "netPayable": net_payable,
            "previouslyPaid": prev_paid,
            "amount": int(payload.amount),
            "remainingAfter": remaining_after,
            "paymentDate": payload.paymentDate,
            "method": payload.method.value,
            "referenceId": payload.referenceId.strip() if payload.referenceId and payload.referenceId.strip() else None,
            "notes": payload.notes.strip() if payload.notes and payload.notes.strip() else None,
            "idempotencyKey": payload.idempotencyKey,
            "recordedByUserId": ObjectId(auth.user_id),
            "recordedByName": actor_name,
            "createdAt": now,
        }
        try:
            self.db.staff_salary_payments.insert_one(doc)
        except DuplicateKeyError:
            raise HTTPException(status_code=409, detail={"code": "DUPLICATE_PAYMENT", "message": "Duplicate salary payment detected."})

        log_staff_activity(
            self.db,
            gym_id=gym_oid,
            actor_user_id=auth.user_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action_type="SALARY_PAYMENT_RECORDED",
            description=f"Recorded salary payout {pay_id} ({payload.salaryMonth}) for {staff_doc['fullName']}: {payload.amount / 100:,.0f}.",
            entity_type="SALARY_PAYMENT",
            entity_id=str(doc["_id"]),
            staff_record_id=staff_doc["_id"],
            staff_code=staff_doc["staffId"],
        )
        return _serialize_salary_payment(doc)

    def get_salary_slip_pdf(self, auth: AuthContext, payment_record_id: str) -> tuple[bytes, str]:
        gym_oid = ObjectId(auth.gym_id)
        pay_oid = StaffRepository._to_object_id(payment_record_id)
        pay_doc = (
            self.db.staff_salary_payments.find_one({"_id": pay_oid, "gymId": gym_oid})
            if pay_oid
            else None
        )
        if pay_doc is None:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Salary payment record not found."})
        gym_doc = self.auth_repo.find_gym_by_id(gym_oid) or {"name": "GymFlow", "currency": "INR"}
        pdf_bytes = generate_salary_slip_pdf(gym_doc=gym_doc, payment=pay_doc)
        return pdf_bytes, f"{pay_doc['slipNumber']}.pdf"

    # ---- Staff Performance Analytics (Owner Only) ----
    @staticmethod
    def _resolve_date_bounds(
        range_preset: Literal["TODAY", "WEEK", "MONTH", "CUSTOM", "ALL"],
        start_date: Optional[str],
        end_date: Optional[str],
    ) -> tuple[Optional[str], Optional[str]]:
        today = datetime.now(timezone.utc).date()
        if range_preset == "TODAY":
            iso = today.isoformat()
            return iso, iso
        if range_preset == "WEEK":
            return (today - timedelta(days=today.weekday())).isoformat(), today.isoformat()
        if range_preset == "MONTH":
            return today.replace(day=1).isoformat(), today.isoformat()
        if range_preset == "CUSTOM":
            return start_date, end_date
        return None, None

    @staticmethod
    def _in_bounds(date_str: Optional[str], bound_start: Optional[str], bound_end: Optional[str]) -> bool:
        if not bound_start and not bound_end:
            return True
        if not date_str:
            return False
        d = date_str[:10]
        if bound_start and d < bound_start:
            return False
        if bound_end and d > bound_end:
            return False
        return True

    def get_staff_performance(
        self,
        auth: AuthContext,
        *,
        range_preset: Literal["TODAY", "WEEK", "MONTH", "CUSTOM", "ALL"] = "ALL",
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> List[StaffPerformanceItemResponse]:
        gym_oid = ObjectId(auth.gym_id)
        bound_start, bound_end = self._resolve_date_bounds(range_preset, start_date, end_date)
        staff_docs = self.staff_repo.list_staff_for_gym(gym_oid)

        members = list(self.db.members.find({"gymId": gym_oid}))
        memberships = list(self.db.memberships.find({"gymId": gym_oid}))
        payments = list(self.db.payments.find({"gymId": gym_oid}))
        tasks = list(self.db.staff_tasks.find({"gymId": gym_oid}))
        activities = list(self.db.staff_activity_logs.find({"gymId": gym_oid}))

        results: List[StaffPerformanceItemResponse] = []
        for s in staff_docs:
            uid = s.get("userId")
            sid = s["_id"]

            mem_count = sum(
                1
                for m in members
                if uid is not None
                and m.get("createdBy") == uid
                and self._in_bounds(_iso(m.get("createdAt"))[:10], bound_start, bound_end)
            )

            staff_pays = [
                p
                for p in payments
                if uid is not None
                and p.get("recordedByUserId") == uid
                and self._in_bounds(p.get("paymentDate"), bound_start, bound_end)
            ]
            collected_amt = sum(
                int(p["amount"]) if p.get("direction") == PaymentDirection.INFLOW.value else -int(p["amount"])
                for p in staff_pays
            )
            collected_cnt = sum(
                1 for p in staff_pays if p.get("direction") == PaymentDirection.INFLOW.value
            )

            staff_tasks = [
                t
                for t in tasks
                if t.get("assignedStaffRecordId") == sid
                and self._in_bounds(_iso(t.get("createdAt"))[:10], bound_start, bound_end)
            ]
            t_assigned = len(staff_tasks)
            t_completed = 0
            t_pending = 0
            t_overdue = 0
            for t in staff_tasks:
                eff = _derive_task_status(t.get("status", "PENDING"), t.get("dueDate", ""))
                if eff == TaskStatus.COMPLETED:
                    t_completed += 1
                elif eff == TaskStatus.OVERDUE:
                    t_overdue += 1
                    t_pending += 1
                else:
                    t_pending += 1

            renewals = sum(
                1
                for ms in memberships
                if uid is not None
                and ms.get("renewedFromMembershipId") is not None
                and ms.get("createdBy") == uid
                and self._in_bounds(_iso(ms.get("createdAt"))[:10], bound_start, bound_end)
            )

            expiry_emails = sum(
                1
                for a in activities
                if a.get("actionType") == "EXPIRY_EMAIL_SENT"
                and (a.get("staffRecordId") == sid or (uid is not None and a.get("actorUserId") == uid))
                and self._in_bounds(_iso(a.get("createdAt"))[:10], bound_start, bound_end)
            )

            results.append(
                StaffPerformanceItemResponse(
                    staffRecordId=str(sid),
                    staffId=s["staffId"],
                    fullName=s["fullName"],
                    designation=s.get("designation", ""),
                    profilePhotoUrl=s.get("profilePhotoUrl"),
                    isActive=bool(s.get("isActive", False)),
                    membersRegistered=mem_count,
                    paymentsCollectedAmount=max(0, collected_amt),
                    paymentsCollectedCount=collected_cnt,
                    tasksAssigned=t_assigned,
                    tasksCompleted=t_completed,
                    tasksPending=t_pending,
                    tasksOverdue=t_overdue,
                    renewalsHandled=renewals,
                    expiryEmailsSent=expiry_emails,
                )
            )
        return results

    # ---- Immutable Staff Activity Logs (Owner Only) ----
    def list_activity_logs(
        self,
        auth: AuthContext,
        *,
        staff_record_id: Optional[str] = None,
        action_type: Optional[str] = None,
        search: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> List[StaffActivityLogResponse]:
        gym_oid = ObjectId(auth.gym_id)
        docs = list(self.db.staff_activity_logs.find({"gymId": gym_oid}).sort("createdAt", DESCENDING))
        q = (search or "").strip().lower()

        target_staff_user_id: Optional[ObjectId] = None
        if staff_record_id and staff_record_id != "ALL":
            s_doc = self.staff_repo.find_staff_by_id_in_gym(gym_oid, staff_record_id)
            if s_doc is not None:
                target_staff_user_id = s_doc.get("userId")

        items: List[StaffActivityLogResponse] = []
        for d in docs:
            if staff_record_id and staff_record_id != "ALL":
                matches_record = str(d.get("staffRecordId")) == staff_record_id
                matches_actor = target_staff_user_id is not None and d.get("actorUserId") == target_staff_user_id
                if not matches_record and not matches_actor:
                    continue
            if action_type and action_type != "ALL" and d.get("actionType") != action_type:
                continue
            created_iso = _iso(d.get("createdAt"))
            if not self._in_bounds(created_iso[:10], start_date, end_date):
                continue
            if q:
                hay = f"{d.get('actorName', '')} {d.get('staffId', '')} {d.get('actionType', '')} {d.get('description', '')}".lower()
                if q not in hay:
                    continue
            items.append(
                StaffActivityLogResponse(
                    id=str(d["_id"]),
                    gymId=str(d["gymId"]),
                    staffRecordId=str(d["staffRecordId"]) if d.get("staffRecordId") else None,
                    staffId=d.get("staffId"),
                    actorUserId=str(d.get("actorUserId", "")),
                    actorName=d.get("actorName", "User"),
                    actorRole=d.get("actorRole", "STAFF"),
                    actionType=d.get("actionType", ""),
                    description=d.get("description", ""),
                    entityType=d.get("entityType"),
                    entityId=d.get("entityId"),
                    details=dict(d.get("details", {})),
                    createdAt=created_iso,
                )
            )
            if len(items) >= 250:
                break
        return items
