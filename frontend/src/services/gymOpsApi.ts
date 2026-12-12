import { requestJson, type ApiResult } from './authApi';
import type {
  AuditLogEntry,
  DurationUnit,
  Member,
  MemberPaymentSummary,
  Membership,
  MembershipPlan,
  PaymentDashboardStats,
  PaymentEntry,
  PaymentMethod,
  PlanType,
} from '../types/gymflow';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

// ---- Plans ----
export async function listPlansApi(): Promise<ApiResult<MembershipPlan[]>> {
  return requestJson<MembershipPlan[]>('/api/v1/plans', { method: 'GET' });
}

export async function createPlanApi(input: {
  name: string;
  planType: PlanType;
  tierLabel?: string;
  durationValue: number;
  durationUnit: DurationUnit;
  price: number;
  description?: string;
  benefits?: string[];
  coverImageUrl?: string;
}): Promise<ApiResult<MembershipPlan>> {
  return requestJson<MembershipPlan>('/api/v1/plans', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function togglePlanActiveApi(planId: string): Promise<ApiResult<MembershipPlan>> {
  return requestJson<MembershipPlan>(`/api/v1/plans/${planId}/toggle`, { method: 'PATCH' });
}

// ---- Members ----
export async function listMembersApi(): Promise<ApiResult<Member[]>> {
  return requestJson<Member[]>('/api/v1/members', { method: 'GET' });
}

export async function createMemberApi(input: {
  fullName: string;
  phone: string;
  email?: string;
  age?: number;
  dateOfBirth?: string;
  address?: string;
  emergencyContact?: { name: string; phone: string; relationship: string };
  joiningDate: string;
  profilePhotoUrl?: string;
  notes?: string;
  planId?: string;
  paymentDueDate?: string;
  initialPaymentAmount?: number;
  paymentMethod?: PaymentMethod;
  referenceId?: string;
}): Promise<
  ApiResult<{
    member: Member;
    membership: Membership | null;
    payment: PaymentEntry | null;
  }>
> {
  return requestJson('/api/v1/members', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateMemberApi(
  memberId: string,
  updates: { status?: 'ACTIVE' | 'INACTIVE'; profilePhotoUrl?: string }
): Promise<ApiResult<Member>> {
  return requestJson<Member>(`/api/v1/members/${memberId}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function getMemberPaymentHistoryApi(
  memberId: string
): Promise<ApiResult<MemberPaymentSummary>> {
  return requestJson<MemberPaymentSummary>(`/api/v1/members/${memberId}/payment-history`, {
    method: 'GET',
  });
}

// ---- Memberships ----
export async function listMembershipsApi(memberId?: string): Promise<ApiResult<Membership[]>> {
  const qs = memberId ? `?memberId=${encodeURIComponent(memberId)}` : '';
  return requestJson<Membership[]>(`/api/v1/memberships${qs}`, { method: 'GET' });
}

export async function assignMembershipApi(input: {
  memberId: string;
  planId: string;
  startDate: string;
  paymentDueDate?: string;
  totalFee?: number;
  initialAmount?: number;
  method?: PaymentMethod;
  referenceId?: string;
  notes?: string;
}): Promise<ApiResult<{ membership: Membership; payment: PaymentEntry | null }>> {
  return requestJson('/api/v1/memberships', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function renewMembershipApi(
  previousMembershipId: string,
  input: {
    planId: string;
    startDate?: string;
    paymentDueDate?: string;
    initialAmount?: number;
    method?: PaymentMethod;
    referenceId?: string;
  }
): Promise<ApiResult<{ membership: Membership; payment: PaymentEntry | null }>> {
  return requestJson(`/api/v1/memberships/${previousMembershipId}/renew`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function freezeMembershipApi(
  membershipId: string,
  reason: string
): Promise<ApiResult<Membership>> {
  return requestJson<Membership>(`/api/v1/memberships/${membershipId}/freeze`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function unfreezeMembershipApi(membershipId: string): Promise<ApiResult<Membership>> {
  return requestJson<Membership>(`/api/v1/memberships/${membershipId}/unfreeze`, {
    method: 'POST',
  });
}

// ---- Payments ----
export type DateRangePreset = 'TODAY' | 'WEEK' | 'MONTH' | 'CUSTOM' | 'ALL';

export async function getPaymentStatsApi(params?: {
  rangePreset?: DateRangePreset;
  startDate?: string;
  endDate?: string;
}): Promise<ApiResult<PaymentDashboardStats>> {
  const qs = new URLSearchParams();
  if (params?.rangePreset) qs.set('rangePreset', params.rangePreset);
  if (params?.startDate) qs.set('startDate', params.startDate);
  if (params?.endDate) qs.set('endDate', params.endDate);
  const query = qs.toString();
  return requestJson<PaymentDashboardStats>(`/api/v1/payments/stats${query ? `?${query}` : ''}`, {
    method: 'GET',
  });
}

export async function listPaymentsApi(params?: {
  search?: string;
  method?: string;
  statusFilter?: string;
  rangePreset?: DateRangePreset;
  startDate?: string;
  endDate?: string;
  memberId?: string;
  sortOrder?: 'newest' | 'oldest';
}): Promise<ApiResult<PaymentEntry[]>> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.method && params.method !== 'ALL') qs.set('method', params.method);
  if (params?.statusFilter && params.statusFilter !== 'ALL') qs.set('statusFilter', params.statusFilter);
  if (params?.rangePreset) qs.set('rangePreset', params.rangePreset);
  if (params?.startDate) qs.set('startDate', params.startDate);
  if (params?.endDate) qs.set('endDate', params.endDate);
  if (params?.memberId) qs.set('memberId', params.memberId);
  if (params?.sortOrder) qs.set('sortOrder', params.sortOrder);
  const query = qs.toString();
  return requestJson<PaymentEntry[]>(`/api/v1/payments${query ? `?${query}` : ''}`, {
    method: 'GET',
  });
}

export async function recordPaymentApi(input: {
  memberId: string;
  membershipId: string;
  amount: number;
  method: PaymentMethod;
  paymentDate: string;
  referenceId?: string;
  notes?: string;
  idempotencyKey?: string;
}): Promise<ApiResult<PaymentEntry>> {
  return requestJson<PaymentEntry>('/api/v1/payments', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function reversePaymentApi(
  paymentId: string,
  reason: string
): Promise<ApiResult<PaymentEntry>> {
  return requestJson<PaymentEntry>(`/api/v1/payments/${paymentId}/reverse`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function listAuditLogsApi(): Promise<ApiResult<AuditLogEntry[]>> {
  return requestJson<AuditLogEntry[]>('/api/v1/payments/audit-logs', { method: 'GET' });
}

export async function downloadPaymentReceiptPdfApi(
  paymentId: string,
  receiptNumber?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/payments/${encodeURIComponent(paymentId)}/receipt`, {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) {
      return { ok: false, error: 'Failed to generate PDF receipt.' };
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Receipt-${receiptNumber || paymentId}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while downloading PDF receipt.' };
  }
}
