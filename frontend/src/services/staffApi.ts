import { requestJson, type ApiResult } from './authApi';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
import type {
  PaymentMethod,
  SalaryType,
  StaffActivityLog,
  StaffModuleSummary,
  StaffMonthlySalarySummary,
  StaffPerformanceItem,
  StaffPermission,
  StaffRecord,
  StaffSalaryOverview,
  StaffSalaryPayment,
  StaffTask,
  TaskPriority,
} from '../types/gymflow';
import type { DateRangePreset } from './gymOpsApi';

export async function getStaffSummaryApi(
  salaryMonth?: string
): Promise<ApiResult<StaffModuleSummary>> {
  const qs = salaryMonth ? `?salaryMonth=${encodeURIComponent(salaryMonth)}` : '';
  return requestJson<StaffModuleSummary>(`/api/v1/staff/summary${qs}`, { method: 'GET' });
}

export async function listStaffApi(filters?: {
  search?: string;
  registrationStatus?: string;
  accountStatus?: string;
}): Promise<ApiResult<StaffRecord[]>> {
  const params = new URLSearchParams();
  if (filters?.search?.trim()) params.set('search', filters.search.trim());
  if (filters?.registrationStatus && filters.registrationStatus !== 'ALL') {
    params.set('registrationStatus', filters.registrationStatus);
  }
  if (filters?.accountStatus && filters.accountStatus !== 'ALL') {
    params.set('accountStatus', filters.accountStatus);
  }
  const qs = params.toString();
  return requestJson<StaffRecord[]>(`/api/v1/staff${qs ? `?${qs}` : ''}`, {
    method: 'GET',
  });
}

export async function createStaffApi(input: {
  fullName: string;
  email: string;
  phone: string;
  designation: string;
  joiningDate?: string;
  profilePhotoUrl?: string;
  salaryType?: SalaryType;
  baseSalary?: number;
  hourlyRate?: number;
  notes?: string;
  permissions: StaffPermission[];
}): Promise<ApiResult<StaffRecord>> {
  return requestJson<StaffRecord>('/api/v1/staff', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateStaffApi(
  staffRecordId: string,
  input: {
    fullName?: string;
    email?: string;
    phone?: string;
    designation?: string;
    joiningDate?: string;
    profilePhotoUrl?: string;
    salaryType?: SalaryType;
    baseSalary?: number;
    hourlyRate?: number;
    notes?: string;
  }
): Promise<ApiResult<StaffRecord>> {
  return requestJson<StaffRecord>(`/api/v1/staff/${staffRecordId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function updateStaffPermissionsApi(
  staffRecordId: string,
  permissions: StaffPermission[]
): Promise<ApiResult<StaffRecord>> {
  return requestJson<StaffRecord>(`/api/v1/staff/${staffRecordId}/permissions`, {
    method: 'PUT',
    body: JSON.stringify({ permissions }),
  });
}

export async function updateStaffStatusApi(
  staffRecordId: string,
  isActive: boolean
): Promise<ApiResult<StaffRecord>> {
  return requestJson<StaffRecord>(`/api/v1/staff/${staffRecordId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
}

export async function resendStaffOtpApi(
  staffRecordId: string
): Promise<ApiResult<StaffRecord>> {
  return requestJson<StaffRecord>(`/api/v1/staff/${staffRecordId}/resend-otp`, {
    method: 'POST',
  });
}

export async function revokeStaffInvitationApi(
  staffRecordId: string
): Promise<ApiResult<StaffRecord>> {
  return requestJson<StaffRecord>(`/api/v1/staff/${staffRecordId}/revoke-invitation`, {
    method: 'POST',
  });
}

export async function resetStaffAccessApi(
  staffRecordId: string
): Promise<ApiResult<StaffRecord>> {
  return requestJson<StaffRecord>(`/api/v1/staff/${staffRecordId}/reset-access`, {
    method: 'POST',
  });
}

// ---- Tasks ----
export async function listStaffTasksApi(filters?: {
  staffRecordId?: string;
  statusFilter?: string;
  priority?: string;
  dueBefore?: string;
  dueAfter?: string;
  search?: string;
}): Promise<ApiResult<StaffTask[]>> {
  const params = new URLSearchParams();
  if (filters?.staffRecordId && filters.staffRecordId !== 'ALL') {
    params.set('staffRecordId', filters.staffRecordId);
  }
  if (filters?.statusFilter && filters.statusFilter !== 'ALL') {
    params.set('statusFilter', filters.statusFilter);
  }
  if (filters?.priority && filters.priority !== 'ALL') {
    params.set('priority', filters.priority);
  }
  if (filters?.dueBefore) params.set('dueBefore', filters.dueBefore);
  if (filters?.dueAfter) params.set('dueAfter', filters.dueAfter);
  if (filters?.search?.trim()) params.set('search', filters.search.trim());
  const qs = params.toString();
  return requestJson<StaffTask[]>(`/api/v1/staff/tasks${qs ? `?${qs}` : ''}`, { method: 'GET' });
}

export async function createStaffTaskApi(input: {
  title: string;
  description: string;
  assignedStaffRecordId: string;
  priority: TaskPriority;
  dueDate: string;
}): Promise<ApiResult<StaffTask>> {
  return requestJson<StaffTask>('/api/v1/staff/tasks', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateStaffTaskApi(
  taskId: string,
  input: {
    title?: string;
    description?: string;
    assignedStaffRecordId?: string;
    priority?: TaskPriority;
    dueDate?: string;
    status?: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
    completionNotes?: string;
  }
): Promise<ApiResult<StaffTask>> {
  return requestJson<StaffTask>(`/api/v1/staff/tasks/${taskId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function updateAssignedTaskProgressApi(
  taskId: string,
  input: {
    status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
    completionNotes?: string;
  }
): Promise<ApiResult<StaffTask>> {
  return requestJson<StaffTask>(`/api/v1/staff/tasks/${taskId}/progress`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function deleteStaffTaskApi(taskId: string): Promise<ApiResult<{ deleted: boolean }>> {
  return requestJson<{ deleted: boolean }>(`/api/v1/staff/tasks/${taskId}`, { method: 'DELETE' });
}

// ---- Salaries (Owner Only) ----
export async function getStaffSalariesApi(month?: string): Promise<ApiResult<StaffSalaryOverview>> {
  const qs = month ? `?month=${encodeURIComponent(month)}` : '';
  return requestJson<StaffSalaryOverview>(`/api/v1/staff/salaries${qs}`, { method: 'GET' });
}

export async function setStaffSalaryConfigApi(
  staffRecordId: string,
  input: {
    salaryMonth: string;
    salaryType: SalaryType;
    baseSalary: number;
    hourlyRate: number;
    hoursWorked: string | number;
    bonus: number;
    deduction: number;
    notes?: string;
  }
): Promise<ApiResult<StaffMonthlySalarySummary>> {
  return requestJson<StaffMonthlySalarySummary>(`/api/v1/staff/${staffRecordId}/salary-config`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export async function recordStaffSalaryPaymentApi(input: {
  staffRecordId: string;
  salaryMonth: string;
  amount: number;
  paymentDate: string;
  method: PaymentMethod;
  referenceId?: string;
  notes?: string;
  idempotencyKey?: string;
}): Promise<ApiResult<StaffSalaryPayment>> {
  return requestJson<StaffSalaryPayment>('/api/v1/staff/salaries/pay', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function downloadSalarySlipPdfApi(
  paymentRecordId: string,
  slipNumber: string
): Promise<boolean> {
  const res = await fetch(
    `${API_BASE}/api/v1/staff/salaries/payments/${encodeURIComponent(paymentRecordId)}/slip`,
    { method: 'GET', credentials: 'include' }
  );
  if (!res.ok) return false;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slipNumber}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return true;
}

// ---- Performance & Activity Logs (Owner Only) ----
export async function getStaffPerformanceApi(filters?: {
  rangePreset?: DateRangePreset;
  startDate?: string;
  endDate?: string;
}): Promise<ApiResult<StaffPerformanceItem[]>> {
  const params = new URLSearchParams();
  if (filters?.rangePreset) params.set('rangePreset', filters.rangePreset);
  if (filters?.startDate) params.set('startDate', filters.startDate);
  if (filters?.endDate) params.set('endDate', filters.endDate);
  const qs = params.toString();
  return requestJson<StaffPerformanceItem[]>(`/api/v1/staff/performance${qs ? `?${qs}` : ''}`, {
    method: 'GET',
  });
}

export async function listStaffActivityLogsApi(filters?: {
  staffRecordId?: string;
  actionType?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
}): Promise<ApiResult<StaffActivityLog[]>> {
  const params = new URLSearchParams();
  if (filters?.staffRecordId && filters.staffRecordId !== 'ALL') {
    params.set('staffRecordId', filters.staffRecordId);
  }
  if (filters?.actionType && filters.actionType !== 'ALL') {
    params.set('actionType', filters.actionType);
  }
  if (filters?.search?.trim()) params.set('search', filters.search.trim());
  if (filters?.startDate) params.set('startDate', filters.startDate);
  if (filters?.endDate) params.set('endDate', filters.endDate);
  const qs = params.toString();
  return requestJson<StaffActivityLog[]>(
    `/api/v1/staff/activity-logs${qs ? `?${qs}` : ''}`,
    { method: 'GET' }
  );
}
