from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import List, Literal, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator
from app.schemas.common import (
    DurationUnit,
    MembershipStatus,
    PaymentDirection,
    PaymentEntryType,
    PaymentMethod,
    PaymentStatus,
    PlanType,
)


def parse_major_to_minor(value: Decimal | str | int | float) -> int:
    """Convert major currency input (e.g. '1500.50') to exact integer minor units (paise)."""
    try:
        dec = Decimal(str(value).strip())
    except (InvalidOperation, ValueError) as exc:
        raise ValueError("Invalid monetary amount.") from exc
    if not dec.is_finite():
        raise ValueError("Monetary amount must be finite.")
    minor = (dec * Decimal("100")).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return int(minor)


class PlanCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    planType: PlanType
    tierLabel: str | None = Field(default=None, max_length=60)
    durationValue: int = Field(..., ge=1, le=3650)
    durationUnit: DurationUnit
    price: int = Field(..., ge=0)
    description: str | None = Field(default=None, max_length=400)
    benefits: List[str] = Field(default_factory=list, max_length=20)
    coverImageUrl: str | None = Field(default=None, max_length=500)


class PlanResponse(BaseModel):
    id: str
    gymId: str
    name: str
    planType: PlanType
    tierLabel: str | None = None
    durationValue: int
    durationUnit: DurationUnit
    price: int
    description: str | None = None
    benefits: List[str] = Field(default_factory=list)
    coverImageUrl: str | None = None
    isActive: bool


class EmergencyContactSchema(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    phone: str = Field(default="", max_length=25)
    relationship: str = Field(default="Family", max_length=50)


class MemberCreateRequest(BaseModel):
    fullName: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=7, max_length=25)
    email: EmailStr | None = None
    age: int | None = Field(default=None, ge=10, le=110)
    dateOfBirth: str | None = Field(default=None, max_length=20)
    address: str | None = Field(default=None, max_length=300)
    emergencyContact: EmergencyContactSchema | None = None
    joiningDate: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    profilePhotoUrl: str | None = None
    notes: str | None = Field(default=None, max_length=500)
    # Optional immediate walk-in enrollment
    planId: str | None = None
    paymentDueDate: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    initialPaymentAmount: int = Field(default=0, ge=0)
    paymentMethod: PaymentMethod = PaymentMethod.UPI
    referenceId: str | None = Field(default=None, max_length=100)

    @field_validator("fullName", "phone")
    @classmethod
    def strip_req(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty.")
        return cleaned

    @field_validator("email")
    @classmethod
    def norm_email(cls, v: EmailStr | None) -> str | None:
        return str(v).strip().lower() if v else None


class MemberUpdateRequest(BaseModel):
    status: Literal["ACTIVE", "INACTIVE"] | None = None
    profilePhotoUrl: str | None = None


class MemberResponse(BaseModel):
    id: str
    gymId: str
    memberCode: str
    fullName: str
    phone: str
    email: str | None = None
    age: int | None = None
    dateOfBirth: str | None = None
    address: str | None = None
    emergencyContact: EmergencyContactSchema | None = None
    joiningDate: str
    status: Literal["ACTIVE", "INACTIVE"]
    profilePhotoUrl: str | None = None
    notes: str | None = None
    isDemo: bool = False
    demoTag: str | None = None
    createdAt: str


class MembershipCreateRequest(BaseModel):
    memberId: str
    planId: str
    startDate: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    paymentDueDate: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    totalFee: int | None = Field(default=None, ge=0)
    initialAmount: int = Field(default=0, ge=0)
    method: PaymentMethod = PaymentMethod.UPI
    referenceId: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=300)


class MembershipRenewRequest(BaseModel):
    planId: str
    startDate: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    paymentDueDate: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    initialAmount: int = Field(default=0, ge=0)
    method: PaymentMethod = PaymentMethod.UPI
    referenceId: str | None = Field(default=None, max_length=100)


class MembershipFreezeRequest(BaseModel):
    reason: str = Field(..., min_length=2, max_length=250)


class MembershipResponse(BaseModel):
    id: str
    gymId: str
    memberId: str
    planId: str
    planName: str
    planType: PlanType
    startDate: str
    originalEndDate: str
    endDate: str
    paymentDueDate: str
    status: MembershipStatus
    totalFrozenDays: int = 0
    frozenAt: str | None = None
    freezeReason: str | None = None
    renewedFromMembershipId: str | None = None
    totalFee: int
    amountPaid: int
    remainingBalance: int
    paymentStatus: PaymentStatus
    isDemo: bool = False
    demoTag: str | None = None


class PaymentCreateRequest(BaseModel):
    memberId: str
    membershipId: str
    amount: int = Field(..., gt=0, description="Amount in integer minor units (paise)")
    method: PaymentMethod
    paymentDate: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    referenceId: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=400)
    idempotencyKey: str | None = Field(default=None, min_length=6, max_length=120)


class PaymentReversalRequest(BaseModel):
    reason: str = Field(..., min_length=5, max_length=300)


class PaymentResponse(BaseModel):
    id: str
    gymId: str
    transactionId: str
    receiptNumber: str
    memberId: str
    memberName: str
    memberCode: str
    membershipId: str
    planName: str
    entryType: PaymentEntryType
    direction: PaymentDirection
    amount: int
    previouslyPaid: int
    remainingBalanceAfter: int
    totalFee: int
    method: PaymentMethod
    paymentDate: str
    referenceId: str | None = None
    notes: str | None = None
    relatedPaymentId: str | None = None
    isReversed: bool
    reversalReason: str | None = None
    recordedByUserId: str
    recordedByName: str
    recordedByRole: str
    membershipPaymentStatusAfter: PaymentStatus
    isDemo: bool = False
    demoTag: str | None = None
    createdAt: str


class PaymentDashboardStatsResponse(BaseModel):
    totalCollected: int
    grossInflow: int
    totalReversed: int
    totalPendingAmount: int
    fullyPaidMembersCount: int
    partiallyPaidMembersCount: int
    pendingMembersCount: int
    overdueMembersCount: int
    transactionCount: int
    methodBreakdown: dict[str, int]
    recentTransactions: List[PaymentResponse]


class MemberPaymentSummaryResponse(BaseModel):
    member: MemberResponse
    totalMembershipFee: int
    totalAmountPaid: int
    outstandingBalance: int
    paymentStatus: PaymentStatus
    memberships: List[MembershipResponse]
    transactions: List[PaymentResponse]


class AuditLogResponse(BaseModel):
    id: str
    gymId: str
    action: str
    entityType: str
    entityId: str
    actorUserId: str
    actorName: str
    actorRole: str
    reason: str | None = None
    details: dict = Field(default_factory=dict)
    createdAt: str
