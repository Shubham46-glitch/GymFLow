from typing import Literal
from fastapi import APIRouter, Depends, Query, Response, status
from pymongo.database import Database
from app.db.mongo import get_database
from app.deps.auth import AuthContext, require_any_permission, require_owner, require_permission
from app.schemas.common import StaffPermission
from app.schemas.staff import (
    StaffCreateRequest,
    StaffPermissionsUpdateRequest,
    StaffSalaryConfigRequest,
    StaffSalaryPaymentRequest,
    StaffStatusUpdateRequest,
    StaffTaskCreateRequest,
    StaffTaskProgressRequest,
    StaffTaskUpdateRequest,
    StaffUpdateRequest,
)
from app.services.staff_ops_service import StaffOpsService
from app.services.staff_service import StaffService

router = APIRouter(prefix="/staff", tags=["Staff Management"])


# ---- Summary & Static Collection Routes (before /{staff_record_id}) ----
@router.get("/summary")
def get_staff_summary(
    salaryMonth: str | None = Query(default=None),
    auth: AuthContext = Depends(require_any_permission(StaffPermission.STAFF_VIEW, StaffPermission.TASKS_MANAGE)),
    db: Database = Depends(get_database),
):
    summary = StaffOpsService(db).get_summary_cards(auth, salary_month=salaryMonth)
    return {"success": True, "data": summary.model_dump()}


@router.get("/tasks")
def list_staff_tasks(
    staffRecordId: str | None = Query(default=None),
    statusFilter: str | None = Query(default=None),
    priority: str | None = Query(default=None),
    dueBefore: str | None = Query(default=None),
    dueAfter: str | None = Query(default=None),
    search: str | None = Query(default=None),
    auth: AuthContext = Depends(require_any_permission(StaffPermission.STAFF_VIEW, StaffPermission.TASKS_MANAGE)),
    db: Database = Depends(get_database),
):
    items = StaffOpsService(db).list_tasks(
        auth,
        staff_record_id=staffRecordId,
        status_filter=statusFilter,
        priority_filter=priority,
        due_before=dueBefore,
        due_after=dueAfter,
        search=search,
    )
    return {"success": True, "data": [i.model_dump() for i in items]}


@router.post("/tasks", status_code=status.HTTP_201_CREATED)
def create_staff_task(
    payload: StaffTaskCreateRequest,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    item = StaffOpsService(db).create_task(auth, payload)
    return {"success": True, "data": item.model_dump()}


@router.patch("/tasks/{task_id}")
def update_staff_task(
    task_id: str,
    payload: StaffTaskUpdateRequest,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    item = StaffOpsService(db).update_task(auth, task_id, payload)
    return {"success": True, "data": item.model_dump()}


@router.patch("/tasks/{task_id}/progress")
def update_assigned_task_progress(
    task_id: str,
    payload: StaffTaskProgressRequest,
    auth: AuthContext = Depends(require_permission(StaffPermission.TASKS_MANAGE)),
    db: Database = Depends(get_database),
):
    item = StaffOpsService(db).update_task_progress(auth, task_id, payload)
    return {"success": True, "data": item.model_dump()}


@router.delete("/tasks/{task_id}", status_code=status.HTTP_200_OK)
def delete_staff_task(
    task_id: str,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    StaffOpsService(db).delete_task(auth, task_id)
    return {"success": True, "data": {"deleted": True}}


@router.get("/salaries")
def get_staff_salaries(
    month: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    overview = StaffOpsService(db).get_salary_overview(auth, salary_month=month)
    return {"success": True, "data": overview.model_dump()}


@router.post("/salaries/pay", status_code=status.HTTP_201_CREATED)
def record_staff_salary_payment(
    payload: StaffSalaryPaymentRequest,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    item = StaffOpsService(db).record_salary_payment(auth, payload)
    return {"success": True, "data": item.model_dump()}


@router.get("/salaries/payments/{payment_record_id}/slip")
def download_staff_salary_slip(
    payment_record_id: str,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    pdf_bytes, filename = StaffOpsService(db).get_salary_slip_pdf(auth, payment_record_id)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/performance")
def get_staff_performance(
    rangePreset: Literal["TODAY", "WEEK", "MONTH", "CUSTOM", "ALL"] = Query(default="ALL"),
    startDate: str | None = Query(default=None),
    endDate: str | None = Query(default=None),
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    items = StaffOpsService(db).get_staff_performance(
        auth,
        range_preset=rangePreset,
        start_date=startDate,
        end_date=endDate,
    )
    return {"success": True, "data": [i.model_dump() for i in items]}


@router.get("/activity-logs")
def get_staff_activity_logs(
    staffRecordId: str | None = Query(default=None),
    actionType: str | None = Query(default=None),
    search: str | None = Query(default=None),
    startDate: str | None = Query(default=None),
    endDate: str | None = Query(default=None),
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    items = StaffOpsService(db).list_activity_logs(
        auth,
        staff_record_id=staffRecordId,
        action_type=actionType,
        search=search,
        start_date=startDate,
        end_date=endDate,
    )
    return {"success": True, "data": [i.model_dump() for i in items]}


# ---- Staff Directory & Lifecycle Routes ----
@router.get("")
def list_staff(
    search: str | None = Query(default=None),
    registrationStatus: str | None = Query(default=None),
    accountStatus: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission(StaffPermission.STAFF_VIEW)),
    db: Database = Depends(get_database),
):
    records = StaffService(db).list_staff(
        auth,
        search=search,
        registration_status=registrationStatus,
        account_status=accountStatus,
    )
    return {"success": True, "data": [r.model_dump() for r in records]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_staff(
    payload: StaffCreateRequest,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    record = StaffService(db).create_staff(auth, payload)
    return {"success": True, "data": record.model_dump()}


@router.get("/{staff_record_id}")
def get_staff_profile(
    staff_record_id: str,
    auth: AuthContext = Depends(require_permission(StaffPermission.STAFF_VIEW)),
    db: Database = Depends(get_database),
):
    record = StaffService(db).get_staff_profile(auth, staff_record_id)
    return {"success": True, "data": record.model_dump()}


@router.patch("/{staff_record_id}")
def update_staff(
    staff_record_id: str,
    payload: StaffUpdateRequest,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    record = StaffService(db).update_staff(auth, staff_record_id, payload)
    return {"success": True, "data": record.model_dump()}


@router.put("/{staff_record_id}/salary-config")
def set_staff_salary_config(
    staff_record_id: str,
    payload: StaffSalaryConfigRequest,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    summary = StaffOpsService(db).set_monthly_salary_config(auth, staff_record_id, payload)
    return {"success": True, "data": summary.model_dump()}


@router.put("/{staff_record_id}/permissions")
def update_staff_permissions(
    staff_record_id: str,
    payload: StaffPermissionsUpdateRequest,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    record = StaffService(db).update_permissions(auth, staff_record_id, payload)
    return {"success": True, "data": record.model_dump()}


@router.patch("/{staff_record_id}/status")
def update_staff_status(
    staff_record_id: str,
    payload: StaffStatusUpdateRequest,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    record = StaffService(db).update_status(auth, staff_record_id, payload)
    return {"success": True, "data": record.model_dump()}


@router.post("/{staff_record_id}/resend-otp")
def resend_staff_otp(
    staff_record_id: str,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    record = StaffService(db).resend_invitation(auth, staff_record_id)
    return {"success": True, "data": record.model_dump()}


@router.post("/{staff_record_id}/revoke-invitation")
def revoke_staff_invitation(
    staff_record_id: str,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    record = StaffService(db).revoke_invitation(auth, staff_record_id)
    return {"success": True, "data": record.model_dump()}


@router.post("/{staff_record_id}/reset-access")
def reset_staff_access(
    staff_record_id: str,
    auth: AuthContext = Depends(require_owner),
    db: Database = Depends(get_database),
):
    record = StaffService(db).reset_staff_access(auth, staff_record_id)
    return {"success": True, "data": record.model_dump()}
