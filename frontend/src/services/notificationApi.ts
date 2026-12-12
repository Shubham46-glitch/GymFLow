import { requestJson, type ApiResult } from './authApi';

export interface MembershipEmailResult {
  sent: boolean;
  recipientEmail: string;
  emailType: 'WELCOME' | 'RENEWAL';
  billAttached?: boolean;
  billFilename?: string | null;
  error?: string | null;
}

export type ReminderNotificationType =
  | 'EXPIRY_7_DAY'
  | 'EXPIRY_2_DAY'
  | 'EXPIRY_DAY'
  | 'EXPIRED'
  | 'PENDING_FEE';

export interface ReminderEmailResult {
  sent: boolean;
  recipientEmail: string;
  notificationType: ReminderNotificationType;
  error?: string | null;
}

export async function sendMembershipEmailApi(input: {
  emailType: 'WELCOME' | 'RENEWAL';
  recipientEmail: string;
  memberName: string;
  memberCode: string;
  planName: string;
  tierLabel?: string;
  benefits?: string[];
  startDate: string;
  endDate: string;
  totalFee: number;
  amountPaid: number;
  remainingBalance: number;
  paymentDueDate?: string;
  currency: string;
  attachBill?: boolean;
  receiptNumber?: string;
  transactionId?: string;
  paymentMethod?: string;
  paymentDate?: string;
  recordedByName?: string;
}): Promise<ApiResult<MembershipEmailResult>> {
  return requestJson<MembershipEmailResult>('/api/v1/notifications/membership-email', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function sendReminderEmailApi(input: {
  notificationType: ReminderNotificationType;
  recipientEmail: string;
  memberName: string;
  memberCode: string;
  planName: string;
  endDate: string;
  totalFee: number;
  amountPaid: number;
  remainingBalance: number;
  paymentDueDate?: string;
  isOverdue?: boolean;
  currency: string;
}): Promise<ApiResult<ReminderEmailResult>> {
  return requestJson<ReminderEmailResult>('/api/v1/notifications/reminder-email', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export interface OccasionEmailBatchResult {
  sentCount: number;
  failedCount: number;
  results: {
    name: string;
    email: string;
    sent: boolean;
    error?: string | null;
  }[];
}

export async function sendOccasionEmailApi(input: {
  occasionTitle: string;
  subject: string;
  message: string;
  recipients: { name: string; email: string }[];
}): Promise<ApiResult<OccasionEmailBatchResult>> {
  return requestJson<OccasionEmailBatchResult>('/api/v1/notifications/occasion-email', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export interface EmailSenderInfo {
  fromHeader: string;
  fromEmail: string;
  emailEnabled: boolean;
}

export async function getEmailSenderInfoApi(): Promise<ApiResult<EmailSenderInfo>> {
  return requestJson<EmailSenderInfo>('/api/v1/notifications/sender-info');
}

export interface CustomFeeEmailResult {
  sent: boolean;
  fromHeader: string;
  fromEmail: string;
  recipientEmail: string;
  subject: string;
  error?: string | null;
}

export async function sendCustomFeeEmailApi(input: {
  recipientEmail: string;
  memberName: string;
  memberCode: string;
  subject: string;
  message: string;
  notificationType?: string;
}): Promise<ApiResult<CustomFeeEmailResult>> {
  return requestJson<CustomFeeEmailResult>('/api/v1/notifications/custom-fee-email', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
