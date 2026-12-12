export type UserRole = 'OWNER' | 'STAFF';

export type StaffPermission =
  | 'dashboard.view'
  | 'members.view'
  | 'members.create'
  | 'members.edit'
  | 'members.delete'
  | 'memberships.view'
  | 'memberships.create'
  | 'memberships.edit'
  | 'payments.view'
  | 'payments.create'
  | 'reports.view'
  | 'staff.view'
  | 'staff.manage'
  | 'tasks.manage'
  | 'settings.manage';

export type RegistrationStatus = 'PENDING_REGISTRATION' | 'ACTIVE' | 'REVOKED';
export type SalaryType = 'MONTHLY' | 'HOURLY';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE';

export interface AuthUser {
  id: string;
  gymId: string;
  staffId?: string | null;
  name: string;
  email: string;
  phone?: string | null;
  designation?: string | null;
  role: UserRole;
  permissions: StaffPermission[];
  isActive: boolean;
  profilePhotoUrl?: string | null;
}

export interface StaffRecord {
  id: string;
  gymId: string;
  userId?: string | null;
  staffId: string;
  fullName: string;
  email: string;
  phone: string;
  designation: string;
  joiningDate?: string | null;
  profilePhotoUrl?: string | null;
  salaryType?: SalaryType | null;
  baseSalary?: number | null;
  hourlyRate?: number | null;
  notes?: string | null;
  permissions: StaffPermission[];
  registrationStatus: RegistrationStatus;
  isActive: boolean;
  invitationExpiresAt?: string | null;
  registeredAt?: string | null;
  otpDeliveryStatus?: 'email' | 'dev_console' | 'failed' | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffTask {
  id: string;
  gymId: string;
  title: string;
  description: string;
  assignedStaffRecordId: string;
  assignedStaffId: string;
  assignedStaffName: string;
  assignedStaffDesignation: string;
  priority: TaskPriority;
  dueDate: string;
  status: TaskStatus;
  completionNotes?: string | null;
  completedAt?: string | null;
  completedByName?: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffSalaryPayment {
  id: string;
  gymId: string;
  paymentId: string;
  slipNumber: string;
  staffRecordId: string;
  staffId: string;
  staffName: string;
  designation: string;
  salaryMonth: string;
  salaryType: SalaryType;
  baseAmount: number;
  bonus: number;
  deduction: number;
  netPayable: number;
  previouslyPaid: number;
  amount: number;
  remainingAfter: number;
  paymentDate: string;
  method: PaymentMethod;
  referenceId?: string | null;
  notes?: string | null;
  recordedByUserId: string;
  recordedByName: string;
  createdAt: string;
}

export interface StaffMonthlySalarySummary {
  staffRecordId: string;
  staffId: string;
  fullName: string;
  designation: string;
  joiningDate?: string | null;
  profilePhotoUrl?: string | null;
  isActive: boolean;
  salaryMonth: string;
  salaryType: SalaryType;
  baseSalary: number;
  hourlyRate: number;
  hoursWorked: string;
  grossPay: number;
  bonus: number;
  deduction: number;
  netPayable: number;
  alreadyPaid: number;
  remainingPayable: number;
  salaryStatus: 'PAID' | 'PARTIAL' | 'PENDING';
  notes?: string | null;
}

export interface StaffSalaryOverview {
  salaryMonth: string;
  totalNetPayable: number;
  totalPaid: number;
  totalRemaining: number;
  summaries: StaffMonthlySalarySummary[];
  payments: StaffSalaryPayment[];
}

export interface StaffPerformanceItem {
  staffRecordId: string;
  staffId: string;
  fullName: string;
  designation: string;
  profilePhotoUrl?: string | null;
  isActive: boolean;
  membersRegistered: number;
  paymentsCollectedAmount: number;
  paymentsCollectedCount: number;
  tasksAssigned: number;
  tasksCompleted: number;
  tasksPending: number;
  tasksOverdue: number;
  renewalsHandled: number;
  expiryEmailsSent: number;
}

export interface StaffActivityLog {
  id: string;
  gymId: string;
  staffRecordId?: string | null;
  staffId?: string | null;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  actionType: string;
  description: string;
  entityType?: string | null;
  entityId?: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface StaffModuleSummary {
  totalStaff: number;
  activeStaff: number;
  pendingTasks: number;
  completedTasks: number;
  overdueTasks: number;
  totalSalaryPayableThisMonth?: number | null;
}

export interface GymProfile {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  timezone: string;
  currency: string;
  staffInviteCode?: string;
  reminderSettings: {
    welcomeEnabled: boolean;
    renewalEnabled: boolean;
    expiry7DayEnabled: boolean;
    expiry2DayEnabled: boolean;
    expiryDayEnabled: boolean;
    expiredEnabled: boolean;
    pendingFeeEnabled: boolean;
    pendingFeeIntervalDays: number;
  };
}

export interface Member {
  id: string;
  gymId: string;
  memberCode: string;
  fullName: string;
  phone: string;
  email?: string;
  dateOfBirth?: string;
  age?: number;
  address?: string;
  emergencyContact?: {
    name: string;
    phone: string;
    relationship: string;
  };
  joiningDate: string;
  status: 'ACTIVE' | 'INACTIVE';
  profilePhotoUrl?: string;
  notes?: string;
  isDemo?: boolean;
  demoTag?: string | null;
}

export type PlanType = 'MONTHLY' | 'QUARTERLY' | 'SIX_MONTH' | 'YEARLY' | 'CUSTOM';
export type DurationUnit = 'DAYS' | 'MONTHS';

export interface MembershipPlan {
  id: string;
  gymId: string;
  name: string;
  planType: PlanType;
  tierLabel?: string;
  durationValue: number;
  durationUnit: DurationUnit;
  price: number; // integer minor units (paise)
  description?: string;
  benefits?: string[];
  coverImageUrl?: string;
  isActive: boolean;
}

export type MembershipStatus = 'ACTIVE' | 'FROZEN' | 'EXPIRED' | 'CANCELLED';
export type PaymentStatus = 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE';

export interface Membership {
  id: string;
  gymId: string;
  memberId: string;
  planId: string;
  planName: string;
  planType: PlanType;
  startDate: string;
  originalEndDate: string;
  endDate: string;
  paymentDueDate?: string;
  status: MembershipStatus;
  totalFrozenDays: number;
  frozenAt?: string;
  freezeReason?: string;
  renewedFromMembershipId?: string;
  totalFee: number; // integer minor units
  amountPaid: number; // integer minor units
  remainingBalance: number; // integer minor units
  paymentStatus: PaymentStatus;
  isDemo?: boolean;
  demoTag?: string | null;
}

export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'OTHER';
export type PaymentEntryType = 'PAYMENT' | 'REVERSAL' | 'ADJUSTMENT';
export type PaymentDirection = 'INFLOW' | 'OUTFLOW';

export interface PaymentEntry {
  id: string;
  gymId: string;
  transactionId: string;
  receiptNumber: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  membershipId: string;
  planName: string;
  entryType: PaymentEntryType;
  direction: PaymentDirection;
  amount: number; // positive integer minor units
  previouslyPaid: number;
  remainingBalanceAfter: number;
  totalFee: number;
  method: PaymentMethod;
  paymentDate: string;
  referenceId?: string | null;
  referenceNumber?: string;
  relatedPaymentId?: string | null;
  isReversed: boolean;
  reversalReason?: string | null;
  reason?: string;
  notes?: string | null;
  recordedByUserId?: string;
  recordedByName: string;
  recordedByRole?: string;
  membershipPaymentStatusAfter: PaymentStatus;
  isDemo?: boolean;
  demoTag?: string | null;
  createdAt?: string;
}

export interface PaymentDashboardStats {
  totalCollected: number;
  grossInflow: number;
  totalReversed: number;
  totalPendingAmount: number;
  fullyPaidMembersCount: number;
  partiallyPaidMembersCount: number;
  pendingMembersCount: number;
  overdueMembersCount: number;
  transactionCount: number;
  methodBreakdown: Record<string, number>;
  recentTransactions: PaymentEntry[];
}

export interface MemberPaymentSummary {
  member: Member;
  totalMembershipFee: number;
  totalAmountPaid: number;
  outstandingBalance: number;
  paymentStatus: PaymentStatus;
  memberships: Membership[];
  transactions: PaymentEntry[];
}

export interface AuditLogEntry {
  id: string;
  gymId: string;
  action: string;
  entityType: string;
  entityId: string;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  reason?: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface NotificationLog {
  id: string;
  gymId: string;
  memberId: string;
  membershipId?: string;
  memberName: string;
  recipientEmail: string;
  notificationType:
    | 'WELCOME'
    | 'RENEWAL_CONFIRMATION'
    | 'EXPIRY_7_DAY'
    | 'EXPIRY_2_DAY'
    | 'EXPIRY_DAY'
    | 'EXPIRED'
    | 'PENDING_FEE'
    | 'OCCASION';
  subject?: string;
  status: 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';
  attemptCount: number;
  sentAt?: string;
  lastError?: string;
}
