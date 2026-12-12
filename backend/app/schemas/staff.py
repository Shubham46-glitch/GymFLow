from decimal import Decimal
from typing import Any, Dict, List, Literal
from pydantic import BaseModel, EmailStr, Field, field_validator
from app.schemas.common import (
    PaymentMethod,
    RegistrationStatus,
    SalaryType,
    StaffPermission,
    TaskPriority,
    TaskStatus,
)


class StaffCreateRequest(BaseModel):
    fullName: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    phone: str = Field(..., min_length=7, max_length=20)
    designation: str = Field(..., min_length=2, max_length=60)
    joiningDate: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    profilePhotoUrl: str | None = Field(default=None, max_length=2_500_000)
    salaryType: SalaryType = SalaryType.MONTHLY
    baseSalary: int = Field(default=0, ge=0)
    hourlyRate: int = Field(default=0, ge=0)
    notes: str | None = Field(default=None, max_length=500)
    permissions: List[StaffPermission] = Field(default_factory=list)

    @field_validator("fullName", "phone", "designation")
    @classmethod
    def strip_required(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class StaffUpdateRequest(BaseModel):
    fullName: str | None = Field(default=None, min_length=2, max_length=100)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, min_length=7, max_length=20)
    designation: str | None = Field(default=None, min_length=2, max_length=60)
    joiningDate: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    profilePhotoUrl: str | None = Field(default=None, max_length=2_500_000)
    salaryType: SalaryType | None = None
    baseSalary: int | None = Field(default=None, ge=0)
    hourlyRate: int | None = Field(default=None, ge=0)
    notes: str | None = Field(default=None, max_length=500)

    @field_validator("fullName", "phone", "designation")
    @classmethod
    def strip_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr | None) -> str | None:
        if value is None:
            return None
        return str(value).strip().lower()


class StaffPermissionsUpdateRequest(BaseModel):
    permissions: List[StaffPermission]


class StaffStatusUpdateRequest(BaseModel):
    isActive: bool


class StaffRecordResponse(BaseModel):
    id: str
    gymId: str
    userId: str | None = None
    staffId: str
    fullName: str
    email: str
    phone: str
    designation: str
    joiningDate: str | None = None
    profilePhotoUrl: str | None = None
    salaryType: SalaryType | None = None
    baseSalary: int | None = None
    hourlyRate: int | None = None
    notes: str | None = None
    permissions: List[str] = Field(default_factory=list)
    registrationStatus: RegistrationStatus
    isActive: bool
    invitationExpiresAt: str | None = None
    registeredAt: str | None = None
    otpDeliveryStatus: Literal["email", "dev_console", "failed"] | None = None
    createdAt: str
    updatedAt: str


# ---- Task Management ----
class StaffTaskCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=140)
    description: str = Field(default="", max_length=1000)
    assignedStaffRecordId: str = Field(..., min_length=4, max_length=64)
    priority: TaskPriority = TaskPriority.MEDIUM
    dueDate: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")

    @field_validator("title", "description")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip()


class StaffTaskUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=140)
    description: str | None = Field(default=None, max_length=1000)
    assignedStaffRecordId: str | None = Field(default=None, min_length=4, max_length=64)
    priority: TaskPriority | None = None
    dueDate: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    status: Literal["PENDING", "IN_PROGRESS", "COMPLETED"] | None = None
    completionNotes: str | None = Field(default=None, max_length=600)


class StaffTaskProgressRequest(BaseModel):
    status: Literal["PENDING", "IN_PROGRESS", "COMPLETED"]
    completionNotes: str | None = Field(default=None, max_length=600)


class StaffTaskResponse(BaseModel):
    id: str
    gymId: str
    title: str
    description: str = ""
    assignedStaffRecordId: str
    assignedStaffId: str
    assignedStaffName: str
    assignedStaffDesignation: str = ""
    priority: TaskPriority
    dueDate: str
    status: TaskStatus
    completionNotes: str | None = None
    completedAt: str | None = None
    completedByName: str | None = None
    createdByName: str = "Owner"
    createdAt: str
    updatedAt: str


# ---- Salary Management ----
class StaffSalaryConfigRequest(BaseModel):
    salaryMonth: str = Field(..., pattern=r"^\d{4}-\d{2}$")
    salaryType: SalaryType
    baseSalary: int = Field(default=0, ge=0, description="Monthly base salary in integer minor units (paise)")
    hourlyRate: int = Field(default=0, ge=0, description="Hourly rate in integer minor units (paise)")
    hoursWorked: Decimal = Field(default=Decimal("0"), ge=Decimal("0"), le=Decimal("744"))
    bonus: int = Field(default=0, ge=0)
    deduction: int = Field(default=0, ge=0)
    notes: str | None = Field(default=None, max_length=400)


class StaffSalaryPaymentRequest(BaseModel):
    staffRecordId: str = Field(..., min_length=4, max_length=64)
    salaryMonth: str = Field(..., pattern=r"^\d{4}-\d{2}$")
    amount: int = Field(..., gt=0, description="Salary payment in integer minor units (paise)")
    paymentDate: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    method: PaymentMethod
    referenceId: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=400)
    idempotencyKey: str | None = Field(default=None, min_length=6, max_length=120)


class StaffSalaryPaymentResponse(BaseModel):
    id: str
    gymId: str
    paymentId: str
    slipNumber: str
    staffRecordId: str
    staffId: str
    staffName: str
    designation: str
    salaryMonth: str
    salaryType: SalaryType
    baseAmount: int
    bonus: int
    deduction: int
    netPayable: int
    previouslyPaid: int
    amount: int
    remainingAfter: int
    paymentDate: str
    method: PaymentMethod
    referenceId: str | None = None
    notes: str | None = None
    recordedByUserId: str
    recordedByName: str
    createdAt: str


class StaffMonthlySalarySummaryResponse(BaseModel):
    staffRecordId: str
    staffId: str
    fullName: str
    designation: str
    joiningDate: str | None = None
    profilePhotoUrl: str | None = None
    isActive: bool
    salaryMonth: str
    salaryType: SalaryType
    baseSalary: int
    hourlyRate: int
    hoursWorked: str
    grossPay: int
    bonus: int
    deduction: int
    netPayable: int
    alreadyPaid: int
    remainingPayable: int
    salaryStatus: Literal["PAID", "PARTIAL", "PENDING"]
    notes: str | None = None


class StaffSalaryOverviewResponse(BaseModel):
    salaryMonth: str
    totalNetPayable: int
    totalPaid: int
    totalRemaining: int
    summaries: List[StaffMonthlySalarySummaryResponse]
    payments: List[StaffSalaryPaymentResponse]


# ---- Performance & Activity Logs ----
class StaffPerformanceItemResponse(BaseModel):
    staffRecordId: str
    staffId: str
    fullName: str
    designation: str
    profilePhotoUrl: str | None = None
    isActive: bool
    membersRegistered: int
    paymentsCollectedAmount: int
    paymentsCollectedCount: int
    tasksAssigned: int
    tasksCompleted: int
    tasksPending: int
    tasksOverdue: int
    renewalsHandled: int
    expiryEmailsSent: int


class StaffActivityLogResponse(BaseModel):
    id: str
    gymId: str
    staffRecordId: str | None = None
    staffId: str | None = None
    actorUserId: str
    actorName: str
    actorRole: str
    actionType: str
    description: str
    entityType: str | None = None
    entityId: str | None = None
    details: Dict[str, Any] = Field(default_factory=dict)
    createdAt: str


class StaffModuleSummaryResponse(BaseModel):
    totalStaff: int
    activeStaff: int
    pendingTasks: int
    completedTasks: int
    overdueTasks: int
    totalSalaryPayableThisMonth: int | None = None
