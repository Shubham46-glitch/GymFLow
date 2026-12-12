import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { INITIAL_GYM, INITIAL_NOTIFICATIONS } from '../data/seedData';
import {
  fetchSessionApi,
  loginApi,
  logoutApi,
  registerOwnerApi,
  registerStaffAccountApi,
  type BackendGym,
} from '../services/authApi';
import {
  assignMembershipApi,
  createMemberApi,
  createPlanApi,
  freezeMembershipApi,
  listMembersApi,
  listMembershipsApi,
  listPaymentsApi,
  listPlansApi,
  recordPaymentApi,
  renewMembershipApi,
  reversePaymentApi,
  togglePlanActiveApi,
  unfreezeMembershipApi,
  updateMemberApi,
} from '../services/gymOpsApi';
import {
  sendCustomFeeEmailApi,
  sendMembershipEmailApi,
  sendOccasionEmailApi,
  sendReminderEmailApi,
  type ReminderNotificationType,
} from '../services/notificationApi';
import type {
  AuthUser,
  DurationUnit,
  GymProfile,
  Member,
  Membership,
  MembershipPlan,
  NotificationLog,
  PaymentEntry,
  PaymentMethod,
  PlanType,
  StaffPermission,
  UserRole,
} from '../types/gymflow';

interface NewMemberInput {
  fullName: string;
  phone: string;
  email?: string;
  age?: number;
  dateOfBirth?: string;
  address?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  emergencyRelationship?: string;
  joiningDate: string;
  profilePhotoUrl?: string;
  notes?: string;
  planId?: string;
  paymentDueDate?: string;
  initialPaymentAmount?: number;
  paymentMethod?: PaymentMethod;
  referenceId?: string;
  sendEmailWithBill?: boolean;
}

interface AssignMembershipInput {
  memberId: string;
  planId: string;
  startDate: string;
  paymentDueDate?: string;
  totalFee?: number;
  initialAmount?: number;
  method?: PaymentMethod;
  referenceNumber?: string;
  notes?: string;
  sendEmailWithBill?: boolean;
}

interface RecordPaymentInput {
  memberId: string;
  membershipId: string;
  amount: number;
  method: PaymentMethod;
  paymentDate: string;
  referenceId?: string;
  notes?: string;
  idempotencyKey?: string;
}

interface GymFlowContextValue {
  currentUser: AuthUser | null;
  authLoading: boolean;
  dataLoading: boolean;
  gym: GymProfile;
  users: AuthUser[];
  members: Member[];
  plans: MembershipPlan[];
  memberships: Membership[];
  payments: PaymentEntry[];
  notifications: NotificationLog[];
  refreshWorkspaceData: (userOverride?: AuthUser | null) => Promise<void>;
  login: (
    email: string,
    password: string,
    role?: UserRole
  ) => Promise<{ ok: boolean; error?: string }>;
  registerOwner: (input: {
    gymName: string;
    ownerName: string;
    email: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  registerStaff: (input: {
    staffId: string;
    email: string;
    otp: string;
    password: string;
    confirmPassword: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  hasPermission: (perm: StaffPermission) => boolean;
  isOwner: boolean;
  addMember: (
    input: NewMemberInput
  ) => Promise<{
    ok: boolean;
    member?: Member;
    membership?: Membership | null;
    payment?: PaymentEntry | null;
    emailNotice?: string;
    error?: string;
  }>;
  updateMemberStatus: (memberId: string, status: 'ACTIVE' | 'INACTIVE') => Promise<{ ok: boolean; error?: string }>;
  updateMemberPhoto: (memberId: string, profilePhotoUrl: string) => Promise<{ ok: boolean; error?: string }>;
  addPlan: (input: {
    name: string;
    planType: PlanType;
    tierLabel?: string;
    durationValue: number;
    durationUnit: DurationUnit;
    price: number;
    description?: string;
    benefits?: string[];
    coverImageUrl?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  togglePlanActive: (planId: string) => Promise<{ ok: boolean; error?: string }>;
  assignMembership: (
    input: AssignMembershipInput
  ) => Promise<{ ok: boolean; error?: string; emailNotice?: string }>;
  renewMembership: (
    previousMembershipId: string,
    input: {
      planId: string;
      startDate?: string;
      paymentDueDate?: string;
      initialAmount?: number;
      method?: PaymentMethod;
    }
  ) => Promise<{ ok: boolean; error?: string; emailNotice?: string }>;
  freezeMembership: (membershipId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  unfreezeMembership: (membershipId: string) => Promise<{ ok: boolean; error?: string }>;
  recordPayment: (
    input: RecordPaymentInput
  ) => Promise<{ ok: boolean; payment?: PaymentEntry; error?: string }>;
  reversePayment: (
    paymentId: string,
    reason: string
  ) => Promise<{ ok: boolean; payment?: PaymentEntry; error?: string }>;
  sendPendingFeeReminder: (membershipId: string) => Promise<{ ok: boolean; message: string }>;
  sendCustomFeeEmail: (input: {
    memberId: string;
    membershipId: string;
    memberName: string;
    memberCode: string;
    recipientEmail: string;
    subject: string;
    message: string;
    notificationType?: NotificationLog['notificationType'];
  }) => Promise<{ ok: boolean; message: string }>;
  sendExpiryReminder: (
    membershipId: string,
    notificationType: Exclude<ReminderNotificationType, 'PENDING_FEE'>
  ) => Promise<{ ok: boolean; message: string }>;
  sendOccasionEmail: (input: {
    occasionTitle: string;
    subject: string;
    message: string;
    memberIds?: string[];
  }) => Promise<{ ok: boolean; message: string }>;
  retryNotification: (logId: string) => Promise<{ ok: boolean; message: string }>;
  updateGymSettings: (updates: Partial<GymProfile>) => void;
}

const GymFlowContext = createContext<GymFlowContextValue | null>(null);

const NOTIF_STORAGE_PREFIX = 'gymflow_notifications_';
const SETTINGS_STORAGE_PREFIX = 'gymflow_settings_';

function loadNotifications(gymId: string): NotificationLog[] {
  try {
    const raw = localStorage.getItem(`${NOTIF_STORAGE_PREFIX}${gymId}`);
    if (!raw) return INITIAL_NOTIFICATIONS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_NOTIFICATIONS;
  } catch {
    return INITIAL_NOTIFICATIONS;
  }
}

function loadSettingsOverrides(gymId: string): Partial<GymProfile> | null {
  try {
    const raw = localStorage.getItem(`${SETTINGS_STORAGE_PREFIX}${gymId}`);
    return raw ? (JSON.parse(raw) as Partial<GymProfile>) : null;
  } catch {
    return null;
  }
}

export const GymFlowProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [gym, setGym] = useState<GymProfile>(INITIAL_GYM);
  const [members, setMembers] = useState<Member[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [payments, setPayments] = useState<PaymentEntry[]>([]);
  const [notifications, setNotifications] = useState<NotificationLog[]>(INITIAL_NOTIFICATIONS);
  const [hydratedGymId, setHydratedGymId] = useState<string | null>(null);
  const currentUserRef = useRef<AuthUser | null>(currentUser);
  currentUserRef.current = currentUser;

  const userHas = (user: AuthUser | null, perm: StaffPermission): boolean => {
    if (!user || !user.isActive) return false;
    if (user.role === 'OWNER') return true;
    return user.permissions.includes(perm);
  };

  const refreshWorkspaceData = useCallback(
    async (userOverride?: AuthUser | null) => {
      const activeUser = userOverride !== undefined ? userOverride : currentUserRef.current;
      if (!activeUser) return;
      setDataLoading(true);
      try {
        const canPlans =
          userHas(activeUser, 'memberships.view') ||
          userHas(activeUser, 'members.view') ||
          userHas(activeUser, 'dashboard.view') ||
          userHas(activeUser, 'payments.view') ||
          userHas(activeUser, 'payments.create');
        const canMembers =
          userHas(activeUser, 'members.view') ||
          userHas(activeUser, 'memberships.view') ||
          userHas(activeUser, 'payments.view') ||
          userHas(activeUser, 'payments.create') ||
          userHas(activeUser, 'dashboard.view');
        const canMemberships = canMembers;
        const canPayments =
          userHas(activeUser, 'payments.view') || userHas(activeUser, 'payments.create');

        const [plansRes, membersRes, msRes, payRes] = await Promise.all([
          canPlans ? listPlansApi() : Promise.resolve(null),
          canMembers ? listMembersApi() : Promise.resolve(null),
          canMemberships ? listMembershipsApi() : Promise.resolve(null),
          canPayments ? listPaymentsApi({ sortOrder: 'newest' }) : Promise.resolve(null),
        ]);

        if (plansRes?.ok && plansRes.data) setPlans(plansRes.data);
        if (membersRes?.ok && membersRes.data) setMembers(membersRes.data);
        if (msRes?.ok && msRes.data) setMemberships(msRes.data);
        if (payRes?.ok && payRes.data) setPayments(payRes.data);
      } finally {
        setDataLoading(false);
      }
    },
    []
  );

  const applyAuthenticatedSession = useCallback(
    async (user: AuthUser, backendGym: BackendGym) => {
      const overrides = loadSettingsOverrides(backendGym.id);
      currentUserRef.current = user;
      setCurrentUser(user);
      setUsers([user]);
      setGym((prev) => ({
        ...prev,
        ...(overrides ?? {}),
        id: backendGym.id,
        name: backendGym.name,
        phone: overrides?.phone || backendGym.phone || prev.phone,
        email: overrides?.email || backendGym.email || prev.email,
        address: overrides?.address || backendGym.address || prev.address,
        timezone: overrides?.timezone || backendGym.timezone || prev.timezone,
        currency: overrides?.currency || backendGym.currency || prev.currency,
      }));
      setNotifications(loadNotifications(backendGym.id));
      setHydratedGymId(backendGym.id);
      await refreshWorkspaceData(user);
    },
    [refreshWorkspaceData]
  );

  useEffect(() => {
    if (!hydratedGymId) return;
    try {
      localStorage.setItem(`${NOTIF_STORAGE_PREFIX}${hydratedGymId}`, JSON.stringify(notifications));
      localStorage.setItem(
        `${SETTINGS_STORAGE_PREFIX}${hydratedGymId}`,
        JSON.stringify({
          phone: gym.phone,
          email: gym.email,
          address: gym.address,
          timezone: gym.timezone,
          currency: gym.currency,
          reminderSettings: gym.reminderSettings,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [hydratedGymId, notifications, gym]);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetchSessionApi();
      if (!active) return;
      if (res.ok && res.data) {
        await applyAuthenticatedSession(res.data.user, res.data.gym);
      } else {
        setCurrentUser(null);
        setUsers([]);
      }
      setAuthLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [applyAuthenticatedSession]);

  const isOwner = currentUser?.role === 'OWNER';

  const hasPermission = (perm: StaffPermission): boolean => userHas(currentUser, perm);

  const login = async (email: string, password: string, role?: UserRole) => {
    const res = await loginApi({ email, password, role });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Invalid email or password.' };
    }
    await applyAuthenticatedSession(res.data.user, res.data.gym);
    return { ok: true };
  };

  const registerOwner = async (input: {
    gymName: string;
    ownerName: string;
    email: string;
    password: string;
  }) => {
    const res = await registerOwnerApi(input);
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Registration failed.' };
    }
    await applyAuthenticatedSession(res.data.user, res.data.gym);
    return { ok: true };
  };

  const registerStaff = async (input: {
    staffId: string;
    email: string;
    otp: string;
    password: string;
    confirmPassword: string;
  }) => {
    const res = await registerStaffAccountApi(input);
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Staff registration failed.' };
    }
    await applyAuthenticatedSession(res.data.user, res.data.gym);
    return { ok: true };
  };

  const logout = async () => {
    setHydratedGymId(null);
    await logoutApi();
    setCurrentUser(null);
    setUsers([]);
    setGym(INITIAL_GYM);
    setMembers([]);
    setPlans([]);
    setMemberships([]);
    setPayments([]);
    setNotifications(INITIAL_NOTIFICATIONS);
  };

  const dispatchMembershipConfirmationEmail = async (params: {
    emailType: 'WELCOME' | 'RENEWAL';
    member: Member;
    plan: MembershipPlan;
    membership: Membership;
    payment?: PaymentEntry | null;
    sendEmailWithBill?: boolean;
  }): Promise<string | undefined> => {
    const { emailType, member, plan, membership, payment, sendEmailWithBill } = params;
    if (!member.email) {
      return sendEmailWithBill
        ? 'Member enrolled, but no email address is on file to send the bill.'
        : undefined;
    }
    const shouldSend =
      sendEmailWithBill !== undefined
        ? sendEmailWithBill
        : emailType === 'WELCOME'
          ? gym.reminderSettings.welcomeEnabled
          : gym.reminderSettings.renewalEnabled;
    if (!shouldSend) return undefined;

    const todayIso = new Date().toISOString().slice(0, 10);
    const notifType = emailType === 'WELCOME' ? 'WELCOME' : 'RENEWAL_CONFIRMATION';
    const res = await sendMembershipEmailApi({
      emailType,
      recipientEmail: member.email,
      memberName: member.fullName,
      memberCode: member.memberCode,
      planName: plan.name,
      tierLabel: plan.tierLabel,
      benefits: plan.benefits ?? [],
      startDate: membership.startDate,
      endDate: membership.endDate,
      totalFee: membership.totalFee,
      amountPaid: membership.amountPaid,
      remainingBalance: membership.remainingBalance,
      paymentDueDate: membership.paymentDueDate,
      currency: gym.currency || 'INR',
      attachBill: true,
      receiptNumber: payment?.receiptNumber,
      transactionId: payment?.transactionId,
      paymentMethod: payment?.method,
      paymentDate: payment?.paymentDate,
      recordedByName: payment?.recordedByName || currentUser?.name,
    });

    const delivered = Boolean(res.ok && res.data?.sent);
    const errText =
      res.data?.error || res.error || (delivered ? undefined : 'Email delivery unavailable.');

    setNotifications((prev) => [
      {
        id: `not_${Date.now()}`,
        gymId: gym.id,
        memberId: member.id,
        membershipId: membership.id,
        memberName: member.fullName,
        recipientEmail: member.email!,
        notificationType: notifType,
        status: delivered ? 'SENT' : 'FAILED',
        attemptCount: 1,
        sentAt: delivered ? todayIso : undefined,
        lastError: delivered ? undefined : errText ?? undefined,
      },
      ...prev,
    ]);

    return delivered
      ? `Enrollment email with PDF bill sent to ${member.email}.`
      : `Saved in database, but email could not be delivered (${errText}).`;
  };

  const addMember = async (input: NewMemberInput) => {
    const res = await createMemberApi({
      fullName: input.fullName.trim(),
      phone: input.phone.trim(),
      email: input.email?.trim() || undefined,
      age: input.age,
      dateOfBirth: input.dateOfBirth,
      address: input.address?.trim() || undefined,
      emergencyContact: input.emergencyName
        ? {
            name: input.emergencyName.trim(),
            phone: input.emergencyPhone?.trim() || '',
            relationship: input.emergencyRelationship?.trim() || 'Family',
          }
        : undefined,
      joiningDate: input.joiningDate,
      profilePhotoUrl: input.profilePhotoUrl,
      notes: input.notes?.trim() || undefined,
      planId: input.planId || undefined,
      paymentDueDate: input.paymentDueDate || undefined,
      initialPaymentAmount: input.initialPaymentAmount ?? 0,
      paymentMethod: input.paymentMethod ?? 'UPI',
      referenceId: input.referenceId?.trim() || undefined,
    });

    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to create member.' };
    }

    const { member, membership, payment } = res.data;
    setMembers((prev) => [member, ...prev]);
    if (membership) setMemberships((prev) => [membership, ...prev]);
    if (payment) setPayments((prev) => [payment, ...prev]);

    let emailNotice: string | undefined;
    if (membership) {
      const plan = plans.find((p) => p.id === membership.planId);
      if (plan) {
        emailNotice = await dispatchMembershipConfirmationEmail({
          emailType: 'WELCOME',
          member,
          plan,
          membership,
          payment,
          sendEmailWithBill: input.sendEmailWithBill,
        });
      }
    }

    return { ok: true, member, membership, payment, emailNotice };
  };

  const updateMemberStatus = async (memberId: string, status: 'ACTIVE' | 'INACTIVE') => {
    const res = await updateMemberApi(memberId, { status });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to update member status.' };
    }
    setMembers((prev) => prev.map((m) => (m.id === memberId ? res.data! : m)));
    return { ok: true };
  };

  const updateMemberPhoto = async (memberId: string, profilePhotoUrl: string) => {
    const res = await updateMemberApi(memberId, { profilePhotoUrl });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to update member photo.' };
    }
    setMembers((prev) => prev.map((m) => (m.id === memberId ? res.data! : m)));
    return { ok: true };
  };

  const addPlan = async (input: {
    name: string;
    planType: PlanType;
    tierLabel?: string;
    durationValue: number;
    durationUnit: DurationUnit;
    price: number;
    description?: string;
    benefits?: string[];
    coverImageUrl?: string;
  }) => {
    const res = await createPlanApi(input);
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to create plan.' };
    }
    setPlans((prev) => [...prev, res.data!]);
    return { ok: true };
  };

  const togglePlanActive = async (planId: string) => {
    const res = await togglePlanActiveApi(planId);
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to toggle plan.' };
    }
    setPlans((prev) => prev.map((p) => (p.id === planId ? res.data! : p)));
    return { ok: true };
  };

  const assignMembership = async (input: AssignMembershipInput) => {
    const res = await assignMembershipApi({
      memberId: input.memberId,
      planId: input.planId,
      startDate: input.startDate,
      paymentDueDate: input.paymentDueDate,
      totalFee: input.totalFee,
      initialAmount: input.initialAmount ?? 0,
      method: input.method ?? 'UPI',
      referenceId: input.referenceNumber,
      notes: input.notes,
    });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to assign membership.' };
    }

    const { membership, payment } = res.data;
    setMemberships((prev) => [membership, ...prev]);
    if (payment) setPayments((prev) => [payment, ...prev]);

    const member = members.find((m) => m.id === membership.memberId);
    const plan = plans.find((p) => p.id === membership.planId);
    let emailNotice: string | undefined;
    if (member && plan) {
      emailNotice = await dispatchMembershipConfirmationEmail({
        emailType: 'WELCOME',
        member,
        plan,
        membership,
        payment,
        sendEmailWithBill: input.sendEmailWithBill,
      });
    }
    return { ok: true, emailNotice };
  };

  const renewMembership = async (
    previousMembershipId: string,
    input: {
      planId: string;
      startDate?: string;
      paymentDueDate?: string;
      initialAmount?: number;
      method?: PaymentMethod;
    }
  ) => {
    const res = await renewMembershipApi(previousMembershipId, {
      planId: input.planId,
      startDate: input.startDate,
      paymentDueDate: input.paymentDueDate,
      initialAmount: input.initialAmount ?? 0,
      method: input.method ?? 'UPI',
    });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Renewal failed.' };
    }

    const { membership, payment } = res.data;
    setMemberships((prev) => [membership, ...prev]);
    if (payment) setPayments((prev) => [payment, ...prev]);

    const member = members.find((m) => m.id === membership.memberId);
    const plan = plans.find((p) => p.id === membership.planId);
    let emailNotice: string | undefined;
    if (member && plan) {
      emailNotice = await dispatchMembershipConfirmationEmail({
        emailType: 'RENEWAL',
        member,
        plan,
        membership,
        payment,
      });
    }
    return { ok: true, emailNotice };
  };

  const freezeMembership = async (membershipId: string, reason: string) => {
    const res = await freezeMembershipApi(membershipId, reason);
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to freeze membership.' };
    }
    setMemberships((prev) => prev.map((m) => (m.id === membershipId ? res.data! : m)));
    return { ok: true };
  };

  const unfreezeMembership = async (membershipId: string) => {
    const res = await unfreezeMembershipApi(membershipId);
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to unfreeze membership.' };
    }
    setMemberships((prev) => prev.map((m) => (m.id === membershipId ? res.data! : m)));
    return { ok: true };
  };

  const recordPayment = async (input: RecordPaymentInput) => {
    const res = await recordPaymentApi(input);
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to record payment.' };
    }
    await refreshWorkspaceData();
    return { ok: true, payment: res.data };
  };

  const reversePayment = async (paymentId: string, reason: string) => {
    const res = await reversePaymentApi(paymentId, reason);
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to reverse payment.' };
    }
    await refreshWorkspaceData();
    return { ok: true, payment: res.data };
  };

  const dispatchMembershipReminderEmail = async (params: {
    ms: Membership;
    member: Member;
    notificationType: ReminderNotificationType;
    existingLogId?: string;
  }): Promise<{ ok: boolean; message: string }> => {
    const { ms, member, notificationType, existingLogId } = params;
    if (!member.email) {
      return { ok: false, message: 'Member has no email address on file.' };
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    if (!existingLogId) {
      const alreadySentToday = notifications.some(
        (n) =>
          n.membershipId === ms.id &&
          n.notificationType === notificationType &&
          n.status === 'SENT' &&
          n.sentAt === todayIso
      );
      if (alreadySentToday) {
        return {
          ok: false,
          message: `Duplicate prevented: ${notificationType.replace(/_/g, ' ')} already sent today.`,
        };
      }
    }

    const res = await sendReminderEmailApi({
      notificationType,
      recipientEmail: member.email,
      memberName: member.fullName,
      memberCode: member.memberCode,
      planName: ms.planName,
      endDate: ms.endDate,
      totalFee: ms.totalFee,
      amountPaid: ms.amountPaid,
      remainingBalance: ms.remainingBalance,
      paymentDueDate: ms.paymentDueDate,
      isOverdue: ms.paymentStatus === 'OVERDUE',
      currency: gym.currency || 'INR',
    });

    const delivered = Boolean(res.ok && res.data?.sent);
    const errText =
      res.data?.error || res.error || (delivered ? undefined : 'Email delivery failed.');

    if (existingLogId) {
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === existingLogId
            ? {
                ...n,
                status: delivered ? 'SENT' : 'FAILED',
                attemptCount: n.attemptCount + 1,
                sentAt: delivered ? todayIso : n.sentAt,
                lastError: delivered ? undefined : errText ?? undefined,
              }
            : n
        )
      );
    } else {
      setNotifications((prev) => [
        {
          id: `not_${Date.now()}`,
          gymId: gym.id,
          memberId: member.id,
          membershipId: ms.id,
          memberName: member.fullName,
          recipientEmail: member.email!,
          notificationType,
          status: delivered ? 'SENT' : 'FAILED',
          attemptCount: 1,
          sentAt: delivered ? todayIso : undefined,
          lastError: delivered ? undefined : errText ?? undefined,
        },
        ...prev,
      ]);
    }

    if (delivered) {
      return {
        ok: true,
        message: `${notificationType.replace(/_/g, ' ')} email delivered to ${member.email}.`,
      };
    }
    return {
      ok: false,
      message: `Email delivery failed (${errText}).`,
    };
  };

  const sendPendingFeeReminder = async (membershipId: string) => {
    const ms = memberships.find((m) => m.id === membershipId);
    if (!ms || ms.remainingBalance <= 0) {
      return { ok: false, message: 'No pending fee balance for this membership.' };
    }
    const member = members.find((m) => m.id === ms.memberId);
    if (!member) {
      return { ok: false, message: 'Member not found.' };
    }
    return dispatchMembershipReminderEmail({
      ms,
      member,
      notificationType: 'PENDING_FEE',
    });
  };

  const sendExpiryReminder = async (
    membershipId: string,
    notificationType: Exclude<ReminderNotificationType, 'PENDING_FEE'>
  ) => {
    const ms = memberships.find((m) => m.id === membershipId);
    if (!ms) return { ok: false, message: 'Membership not found.' };
    const member = members.find((m) => m.id === ms.memberId);
    if (!member) return { ok: false, message: 'Member not found.' };
    return dispatchMembershipReminderEmail({
      ms,
      member,
      notificationType,
    });
  };

  const retryNotification = async (logId: string) => {
    const log = notifications.find((n) => n.id === logId);
    if (!log) return { ok: false, message: 'Notification log not found.' };
    const ms = memberships.find((m) => m.id === log.membershipId);
    const member = members.find((m) => m.id === log.memberId);
    if (!ms || !member) {
      return { ok: false, message: 'Associated membership or member not found.' };
    }
    const typeMap: Record<string, ReminderNotificationType | undefined> = {
      EXPIRY_7_DAY: 'EXPIRY_7_DAY',
      EXPIRY_2_DAY: 'EXPIRY_2_DAY',
      EXPIRY_DAY: 'EXPIRY_DAY',
      EXPIRED: 'EXPIRED',
      PENDING_FEE: 'PENDING_FEE',
    };
    const remType = typeMap[log.notificationType];
    if (!remType) {
      return { ok: false, message: 'Retry is only available for reminder emails.' };
    }
    return dispatchMembershipReminderEmail({
      ms,
      member,
      notificationType: remType,
      existingLogId: log.id,
    });
  };

  const sendOccasionEmail = async (input: {
    occasionTitle: string;
    subject: string;
    message: string;
    memberIds?: string[];
  }) => {
    const targetMembers = (
      input.memberIds && input.memberIds.length > 0
        ? members.filter((m) => input.memberIds!.includes(m.id))
        : members
    ).filter((m) => Boolean(m.email && m.email.trim()));

    if (targetMembers.length === 0) {
      return {
        ok: false,
        message: 'No selected members have an email address on file.',
      };
    }

    const res = await sendOccasionEmailApi({
      occasionTitle: input.occasionTitle,
      subject: input.subject,
      message: input.message,
      recipients: targetMembers.map((m) => ({
        name: m.fullName,
        email: m.email!.trim(),
      })),
    });

    if (!res.ok || !res.data) {
      return { ok: false, message: res.error ?? 'Failed to send occasion email.' };
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const logs: NotificationLog[] = res.data.results.map((item, idx) => {
      const matched = targetMembers.find(
        (m) => m.email?.trim().toLowerCase() === item.email.toLowerCase()
      );
      return {
        id: `not_${Date.now()}_${idx}`,
        gymId: gym.id,
        memberId: matched?.id ?? '',
        memberName: matched?.fullName ?? item.name,
        recipientEmail: item.email,
        notificationType: 'OCCASION',
        subject: input.occasionTitle,
        status: item.sent ? 'SENT' : 'FAILED',
        attemptCount: 1,
        sentAt: item.sent ? todayIso : undefined,
        lastError: item.sent ? undefined : item.error ?? 'Email delivery failed.',
      };
    });

    setNotifications((prev) => [...logs, ...prev]);

    if (res.data.sentCount > 0 && res.data.failedCount === 0) {
      return {
        ok: true,
        message: `Occasion email sent to ${res.data.sentCount} member${res.data.sentCount === 1 ? '' : 's'}.`,
      };
    }
    return {
      ok: res.data.sentCount > 0,
      message: `Sent to ${res.data.sentCount}, failed for ${res.data.failedCount}. Check Email History below.`,
    };
  };

  const sendCustomFeeEmail = async (input: {
    memberId: string;
    membershipId: string;
    memberName: string;
    memberCode: string;
    recipientEmail: string;
    subject: string;
    message: string;
    notificationType?: NotificationLog['notificationType'];
  }): Promise<{ ok: boolean; message: string }> => {
    const res = await sendCustomFeeEmailApi({
      recipientEmail: input.recipientEmail,
      memberName: input.memberName,
      memberCode: input.memberCode,
      subject: input.subject,
      message: input.message,
      notificationType: input.notificationType,
    });
    const delivered = Boolean(res.ok && res.data?.sent);
    const errText =
      res.data?.error || res.error || (delivered ? undefined : 'Email delivery failed.');
    const todayIso = new Date().toISOString().slice(0, 10);

    setNotifications((prev) => [
      {
        id: `not_${Date.now()}`,
        gymId: gym.id,
        memberId: input.memberId,
        membershipId: input.membershipId,
        memberName: input.memberName,
        recipientEmail: input.recipientEmail,
        notificationType: input.notificationType ?? 'PENDING_FEE',
        subject: input.subject,
        status: delivered ? 'SENT' : 'FAILED',
        attemptCount: 1,
        sentAt: delivered ? todayIso : undefined,
        lastError: delivered ? undefined : errText ?? undefined,
      },
      ...prev,
    ]);

    if (delivered) {
      return {
        ok: true,
        message: `Email sent from ${res.data?.fromEmail ?? 'GymFlow'} to ${input.recipientEmail}.`,
      };
    }
    return {
      ok: false,
      message: `Email delivery failed (${errText}).`,
    };
  };

  const updateGymSettings = (updates: Partial<GymProfile>) => {
    setGym((prev) => ({
      ...prev,
      ...updates,
      reminderSettings: updates.reminderSettings
        ? { ...prev.reminderSettings, ...updates.reminderSettings }
        : prev.reminderSettings,
    }));
  };

  return (
    <GymFlowContext.Provider
      value={{
        currentUser,
        authLoading,
        dataLoading,
        gym,
        users,
        members,
        plans,
        memberships,
        payments,
        notifications,
        refreshWorkspaceData,
        login,
        registerOwner,
        registerStaff,
        logout,
        hasPermission,
        isOwner,
        addMember,
        updateMemberStatus,
        updateMemberPhoto,
        addPlan,
        togglePlanActive,
        assignMembership,
        renewMembership,
        freezeMembership,
        unfreezeMembership,
        recordPayment,
        reversePayment,
        sendPendingFeeReminder,
        sendCustomFeeEmail,
        sendExpiryReminder,
        sendOccasionEmail,
        retryNotification,
        updateGymSettings,
      }}
    >
      {children}
    </GymFlowContext.Provider>
  );
};

export function useGymFlow() {
  const ctx = useContext(GymFlowContext);
  if (!ctx) throw new Error('useGymFlow must be used inside GymFlowProvider');
  return ctx;
}
