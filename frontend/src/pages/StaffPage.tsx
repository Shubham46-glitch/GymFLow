import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  BarChart3,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Edit3,
  Eye,
  History,
  Loader2,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { useGymFlow } from '../context/GymFlowContext';
import { Avatar } from '../components/Avatar';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { StaffActivityTab } from '../components/staff/StaffActivityTab';
import { StaffPerformanceTab } from '../components/staff/StaffPerformanceTab';
import { StaffPermissionsTab } from '../components/staff/StaffPermissionsTab';
import { StaffSalaryTab } from '../components/staff/StaffSalaryTab';
import { StaffTasksTab } from '../components/staff/StaffTasksTab';
import { ALL_PERMISSIONS } from '../components/staff/staffPermissions';
import {
  createStaffApi,
  getStaffSummaryApi,
  listStaffActivityLogsApi,
  listStaffApi,
  resendStaffOtpApi,
  resetStaffAccessApi,
  revokeStaffInvitationApi,
  updateStaffApi,
  updateStaffPermissionsApi,
  updateStaffStatusApi,
} from '../services/staffApi';
import type {
  SalaryType,
  StaffActivityLog,
  StaffModuleSummary,
  StaffPermission,
  StaffRecord,
} from '../types/gymflow';
import { formatCurrency, formatDate } from '../utils/format';
import { readProfilePhotoFile } from '../utils/imageUpload';

type StaffTabKey =
  | 'DIRECTORY'
  | 'TASKS'
  | 'SALARY'
  | 'PERFORMANCE'
  | 'ACTIVITY'
  | 'PERMISSIONS';

export const StaffPage: React.FC = () => {
  const { currentUser, isOwner, hasPermission } = useGymFlow();
  const canViewDirectory = isOwner || hasPermission('staff.view');
  const canUpdateTasks = isOwner || hasPermission('tasks.manage');
  const canAccessPage = canViewDirectory || canUpdateTasks;

  const [activeTab, setActiveTab] = useState<StaffTabKey>(
    canViewDirectory ? 'DIRECTORY' : 'TASKS'
  );
  const [summary, setSummary] = useState<StaffModuleSummary | null>(null);
  const [records, setRecords] = useState<StaffRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [regFilter, setRegFilter] = useState('ALL');
  const [acctFilter, setAcctFilter] = useState('ALL');
  const [salaryFilter, setSalaryFilter] = useState('ALL');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedStaffId, setCopiedStaffId] = useState<string | null>(null);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setBanner({ type, text });
  }, []);

  // Create Staff Modal
  const todayIso = new Date().toISOString().slice(0, 10);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createPhotoErr, setCreatePhotoErr] = useState('');
  const [createForm, setCreateForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    designation: 'Front Desk Executive',
    joiningDate: todayIso,
    salaryType: 'MONTHLY' as SalaryType,
    salaryMajor: '',
    profilePhotoUrl: '',
    notes: '',
    permissions: [
      'dashboard.view',
      'members.view',
      'members.create',
      'memberships.view',
      'memberships.create',
      'tasks.manage',
    ] as StaffPermission[],
  });

  // Edit Staff Modal
  const [editTarget, setEditTarget] = useState<StaffRecord | null>(null);
  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState('');
  const [editPhotoErr, setEditPhotoErr] = useState('');
  const [editForm, setEditForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    designation: '',
    joiningDate: '',
    salaryType: 'MONTHLY' as SalaryType,
    salaryMajor: '',
    profilePhotoUrl: '',
    notes: '',
  });

  // Staff Profile Modal (Individual profile + activity logs)
  const [profileTarget, setProfileTarget] = useState<StaffRecord | null>(null);
  const [profileLogs, setProfileLogs] = useState<StaffActivityLog[]>([]);
  const [profileLogsLoading, setProfileLogsLoading] = useState(false);

  const loadSummary = useCallback(async () => {
    if (!canAccessPage) return;
    const res = await getStaffSummaryApi();
    if (res.ok && res.data) {
      setSummary(res.data);
    }
  }, [canAccessPage]);

  const loadStaff = useCallback(async () => {
    if (!canViewDirectory) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const res = await listStaffApi({
      search,
      registrationStatus: regFilter,
      accountStatus: acctFilter,
    });
    if (res.ok && res.data) {
      setRecords(res.data);
    } else {
      setBanner({ type: 'err', text: res.error ?? 'Failed to load staff records.' });
    }
    setLoading(false);
  }, [canViewDirectory, search, regFilter, acctFilter]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  useEffect(() => {
    if (!profileTarget || !isOwner) {
      setProfileLogs([]);
      return;
    }
    let active = true;
    setProfileLogsLoading(true);
    listStaffActivityLogsApi({ staffRecordId: profileTarget.id }).then((res) => {
      if (!active) return;
      setProfileLogs(res.ok && res.data ? res.data.slice(0, 15) : []);
      setProfileLogsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [profileTarget, isOwner]);

  if (!canAccessPage) {
    return (
      <div className="rounded-xl bg-[#151820] border border-[#272C37] p-8 text-center text-sm text-[#9CA3AF]">
        You do not have permission to access Staff &amp; Access.
      </div>
    );
  }

  const displayedRecords =
    salaryFilter === 'ALL'
      ? records
      : records.filter((r) => (r.salaryType || 'MONTHLY') === salaryFilter);

  const copyCode = async (staffCode: string) => {
    try {
      await navigator.clipboard.writeText(staffCode);
      setCopiedStaffId(staffCode);
      setTimeout(() => setCopiedStaffId(null), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handlePhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onSuccess: (url: string) => void,
    onErr: (msg: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      onErr('');
      const res = await readProfilePhotoFile(file);
      if (!res.ok) {
        onErr(res.error);
        return;
      }
      onSuccess(res.dataUrl);
    } catch (err) {
      onErr(err instanceof Error ? err.message : 'Unable to upload photo.');
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating || !isOwner) return;
    setCreateError('');
    setCreating(true);
    try {
      const minorSalary = createForm.salaryMajor
        ? Math.round(Number(createForm.salaryMajor) * 100)
        : 0;
      const res = await createStaffApi({
        fullName: createForm.fullName,
        email: createForm.email,
        phone: createForm.phone,
        designation: createForm.designation,
        joiningDate: createForm.joiningDate || todayIso,
        profilePhotoUrl: createForm.profilePhotoUrl || undefined,
        salaryType: createForm.salaryType,
        baseSalary: createForm.salaryType === 'MONTHLY' ? minorSalary : 0,
        hourlyRate: createForm.salaryType === 'HOURLY' ? minorSalary : 0,
        notes: createForm.notes.trim() || undefined,
        permissions: createForm.permissions,
      });
      if (!res.ok || !res.data) {
        setCreateError(res.error ?? 'Failed to create staff record.');
        return;
      }
      setRecords((prev) => [res.data!, ...prev]);
      setCreateOpen(false);
      loadSummary();
      setBanner({
        type: 'ok',
        text:
          res.data.otpDeliveryStatus === 'email'
            ? `Created staff record ${res.data.staffId} (${res.data.fullName}). Verification OTP emailed to ${res.data.email}.`
            : `Created staff record ${res.data.staffId} (${res.data.fullName}). SMTP email is disabled/unconfigured in backend/.env — check the backend terminal ([DEV INVITE OTP]).`,
      });
      setCreateForm({
        fullName: '',
        email: '',
        phone: '',
        designation: 'Front Desk Executive',
        joiningDate: todayIso,
        salaryType: 'MONTHLY',
        salaryMajor: '',
        profilePhotoUrl: '',
        notes: '',
        permissions: [
          'dashboard.view',
          'members.view',
          'members.create',
          'memberships.view',
          'memberships.create',
          'tasks.manage',
        ],
      });
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (rec: StaffRecord) => {
    setEditError('');
    setEditPhotoErr('');
    setEditTarget(rec);
    const salMinor =
      (rec.salaryType || 'MONTHLY') === 'HOURLY' ? rec.hourlyRate ?? 0 : rec.baseSalary ?? 0;
    setEditForm({
      fullName: rec.fullName,
      email: rec.email,
      phone: rec.phone,
      designation: rec.designation,
      joiningDate: rec.joiningDate || todayIso,
      salaryType: rec.salaryType || 'MONTHLY',
      salaryMajor: salMinor > 0 ? String(salMinor / 100) : '0',
      profilePhotoUrl: rec.profilePhotoUrl ?? '',
      notes: rec.notes ?? '',
    });
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || editing || !isOwner) return;
    setEditError('');
    setEditing(true);
    try {
      const minorSalary = editForm.salaryMajor
        ? Math.round(Number(editForm.salaryMajor) * 100)
        : 0;
      const res = await updateStaffApi(editTarget.id, {
        fullName: editForm.fullName,
        email: editForm.email,
        phone: editForm.phone,
        designation: editForm.designation,
        joiningDate: editForm.joiningDate || undefined,
        salaryType: editForm.salaryType,
        baseSalary: editForm.salaryType === 'MONTHLY' ? minorSalary : 0,
        hourlyRate: editForm.salaryType === 'HOURLY' ? minorSalary : 0,
        profilePhotoUrl: editForm.profilePhotoUrl || undefined,
        notes: editForm.notes.trim() || undefined,
      });
      if (!res.ok || !res.data) {
        setEditError(res.error ?? 'Failed to update staff details.');
        return;
      }
      setRecords((prev) => prev.map((r) => (r.id === res.data!.id ? res.data! : r)));
      if (profileTarget?.id === res.data.id) setProfileTarget(res.data);
      setEditTarget(null);
      loadSummary();
      setBanner({ type: 'ok', text: `Updated profile details for ${res.data.fullName}.` });
    } finally {
      setEditing(false);
    }
  };

  const handleTogglePermission = async (rec: StaffRecord, perm: StaffPermission) => {
    if (!isOwner || busyId) return;
    const nextPerms = rec.permissions.includes(perm)
      ? rec.permissions.filter((p) => p !== perm)
      : [...rec.permissions, perm];

    setBusyId(rec.id);
    const res = await updateStaffPermissionsApi(rec.id, nextPerms);
    setBusyId(null);
    if (!res.ok || !res.data) {
      setBanner({ type: 'err', text: res.error ?? 'Failed to update permissions.' });
      return;
    }
    setRecords((prev) => prev.map((r) => (r.id === res.data!.id ? res.data! : r)));
    if (profileTarget?.id === res.data.id) setProfileTarget(res.data);
    setBanner({
      type: 'ok',
      text: `Updated permissions for ${res.data.fullName}. Enforced immediately on backend.`,
    });
  };

  const handleToggleStatus = async (rec: StaffRecord) => {
    if (!isOwner || busyId) return;
    setBusyId(rec.id);
    const res = await updateStaffStatusApi(rec.id, !rec.isActive);
    setBusyId(null);
    if (!res.ok || !res.data) {
      setBanner({ type: 'err', text: res.error ?? 'Failed to update account status.' });
      return;
    }
    setRecords((prev) => prev.map((r) => (r.id === res.data!.id ? res.data! : r)));
    if (profileTarget?.id === res.data.id) setProfileTarget(res.data);
    loadSummary();
    setBanner({
      type: 'ok',
      text: `${res.data.fullName} is now ${res.data.isActive ? 'Active' : 'Deactivated'}.`,
    });
  };

  const handleResendOtp = async (rec: StaffRecord) => {
    if (!isOwner || busyId) return;
    setBusyId(rec.id);
    const res = await resendStaffOtpApi(rec.id);
    setBusyId(null);
    if (!res.ok || !res.data) {
      setBanner({ type: 'err', text: res.error ?? 'Failed to resend OTP.' });
      return;
    }
    setRecords((prev) => prev.map((r) => (r.id === res.data!.id ? res.data! : r)));
    setBanner({
      type: 'ok',
      text:
        res.data.otpDeliveryStatus === 'email'
          ? `Fresh verification OTP emailed for ${res.data.staffId} (${res.data.email}).`
          : `Fresh OTP generated for ${res.data.staffId} ([DEV INVITE OTP] in backend logs).`,
    });
  };

  const handleRevokeInvitation = async (rec: StaffRecord) => {
    if (!isOwner || busyId) return;
    setBusyId(rec.id);
    const res = await revokeStaffInvitationApi(rec.id);
    setBusyId(null);
    if (!res.ok || !res.data) {
      setBanner({ type: 'err', text: res.error ?? 'Failed to revoke invitation.' });
      return;
    }
    setRecords((prev) => prev.map((r) => (r.id === res.data!.id ? res.data! : r)));
    setBanner({
      type: 'ok',
      text: `Invitation revoked for ${res.data.staffId}.`,
    });
  };

  const handleResetAccess = async (rec: StaffRecord) => {
    if (!isOwner || busyId) return;
    setBusyId(rec.id);
    const res = await resetStaffAccessApi(rec.id);
    setBusyId(null);
    if (!res.ok || !res.data) {
      setBanner({ type: 'err', text: res.error ?? 'Failed to reset staff access.' });
      return;
    }
    setRecords((prev) => prev.map((r) => (r.id === res.data!.id ? res.data! : r)));
    loadSummary();
    setBanner({
      type: 'ok',
      text:
        res.data.otpDeliveryStatus === 'email'
          ? `Access reset for ${res.data.staffId}. New OTP emailed to ${res.data.email}.`
          : `Access reset for ${res.data.staffId}. Check backend logs for [DEV INVITE OTP].`,
    });
  };

  const toggleCreatePerm = (perm: StaffPermission) => {
    setCreateForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  const availableTabs: { key: StaffTabKey; label: string; icon: React.FC<{ className?: string }> }[] = [
    ...(canViewDirectory ? [{ key: 'DIRECTORY' as const, label: 'Staff Directory', icon: Users }] : []),
    ...(canUpdateTasks ? [{ key: 'TASKS' as const, label: 'Task Management', icon: ClipboardList }] : []),
    ...(isOwner
      ? [
          { key: 'SALARY' as const, label: 'Salary Management', icon: Wallet },
          { key: 'PERFORMANCE' as const, label: 'Performance', icon: BarChart3 },
          { key: 'ACTIVITY' as const, label: 'Activity Logs', icon: History },
          { key: 'PERMISSIONS' as const, label: 'Permissions', icon: ShieldCheck },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
            Staff &amp; Access Control
          </h1>
          <p className="text-sm text-[#9CA3AF]">
            Directory, task delegation, monthly/hourly salary payouts, performance analytics, activity audit logs, and RBAC permissions.
          </p>
        </div>
        {isOwner && (
          <button
            type="button"
            onClick={() => {
              setCreateError('');
              setCreatePhotoErr('');
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] text-xs font-semibold cursor-pointer self-start shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Add Staff Member
          </button>
        )}
      </div>

      {/* Top Summary Cards */}
      <div
        className={`grid grid-cols-2 ${
          isOwner ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
        } gap-3`}
      >
        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] flex items-center justify-between">
            <span>Total Staff</span>
            <Users className="w-4 h-4 text-[#F97316]" />
          </div>
          <div className="text-2xl font-bold text-[#F8FAFC] tabular-nums">
            {summary?.totalStaff ?? records.length}
          </div>
        </div>

        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] flex items-center justify-between">
            <span>Active Staff</span>
            <UserCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-400 tabular-nums">
            {summary?.activeStaff ?? records.filter((r) => r.isActive).length}
          </div>
        </div>

        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] flex items-center justify-between">
            <span>Pending Tasks</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-amber-400 tabular-nums">
            {summary?.pendingTasks ?? 0}
          </div>
        </div>

        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] flex items-center justify-between">
            <span>Completed Tasks</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-[#F8FAFC] tabular-nums">
            {summary?.completedTasks ?? 0}
          </div>
        </div>

        {isOwner && (
          <div className="rounded-xl bg-[#151820] border border-[#272C37] p-4 space-y-1 col-span-2 lg:col-span-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] flex items-center justify-between">
              <span>Payable This Month</span>
              <Wallet className="w-4 h-4 text-[#FB923C]" />
            </div>
            <div className="text-2xl font-bold text-[#FB923C] tabular-nums">
              {formatCurrency(summary?.totalSalaryPayableThisMonth ?? 0)}
            </div>
          </div>
        )}
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`rounded-lg px-4 py-3 text-xs font-medium border flex items-center justify-between gap-3 ${
            banner.type === 'ok'
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/12 border-rose-500/30 text-rose-400'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 6 Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-[#151820] p-1 rounded-xl border border-[#272C37] w-fit">
        {availableTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                active
                  ? 'bg-[#F97316] text-[#111317]'
                  : 'text-[#9CA3AF] hover:text-white hover:bg-[#1E232D]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Staff Directory */}
      {activeTab === 'DIRECTORY' && canViewDirectory && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Staff ID, full name, email, phone, or designation..."
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#151820] border border-[#272C37] text-sm text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316]"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <select
                value={regFilter}
                onChange={(e) => setRegFilter(e.target.value)}
                className="h-10 px-3 rounded-lg bg-[#151820] border border-[#272C37] text-xs font-medium text-[#F8FAFC] cursor-pointer"
              >
                <option value="ALL">All Registration States</option>
                <option value="PENDING_REGISTRATION">Pending Registration</option>
                <option value="ACTIVE">Registered (Active)</option>
                <option value="REVOKED">Revoked</option>
              </select>

              <select
                value={acctFilter}
                onChange={(e) => setAcctFilter(e.target.value)}
                className="h-10 px-3 rounded-lg bg-[#151820] border border-[#272C37] text-xs font-medium text-[#F8FAFC] cursor-pointer"
              >
                <option value="ALL">All Account States</option>
                <option value="ACTIVE">Active Accounts</option>
                <option value="DEACTIVATED">Deactivated Accounts</option>
              </select>

              {isOwner && (
                <select
                  value={salaryFilter}
                  onChange={(e) => setSalaryFilter(e.target.value)}
                  className="h-10 px-3 rounded-lg bg-[#151820] border border-[#272C37] text-xs font-medium text-[#F8FAFC] cursor-pointer"
                >
                  <option value="ALL">All Salary Types</option>
                  <option value="MONTHLY">Monthly Salary</option>
                  <option value="HOURLY">Hourly Rate</option>
                </select>
              )}
            </div>
          </div>

          {loading ? (
            <div className="rounded-xl bg-[#151820] border border-[#272C37] p-10 flex items-center justify-center gap-2 text-xs text-[#9CA3AF]">
              <Loader2 className="w-4 h-4 animate-spin text-[#F97316]" />
              Loading staff directory...
            </div>
          ) : displayedRecords.length === 0 ? (
            <div className="rounded-xl bg-[#151820] border border-[#272C37] p-10 text-center space-y-2">
              <ShieldCheck className="w-8 h-8 text-[#F97316] mx-auto" />
              <div className="text-sm font-semibold text-[#F8FAFC]">No Staff Records Found</div>
              <p className="text-xs text-[#9CA3AF]">
                Invite your trainers or front-desk staff to issue unique Staff IDs and OTP verification.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {displayedRecords.map((rec) => {
                const isSelf = rec.userId && currentUser?.id === rec.userId;
                const accountLabel =
                  rec.registrationStatus === 'ACTIVE'
                    ? rec.isActive
                      ? 'ACTIVE'
                      : 'DEACTIVATED'
                    : rec.registrationStatus === 'REVOKED'
                      ? 'REVOKED'
                      : 'PENDING';
                const salType = rec.salaryType || 'MONTHLY';
                const salAmount =
                  salType === 'HOURLY' ? rec.hourlyRate ?? 0 : rec.baseSalary ?? 0;

                return (
                  <div
                    key={rec.id}
                    className="rounded-xl bg-[#151820] border border-[#272C37] p-4 sm:p-5 shadow-sm flex flex-wrap items-start justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5">
                      <Avatar
                        name={rec.fullName}
                        src={rec.profilePhotoUrl ?? undefined}
                        size="lg"
                        accentRing
                      />
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-[#F8FAFC]">{rec.fullName}</h3>
                          <button
                            type="button"
                            onClick={() => copyCode(rec.staffId)}
                            title="Copy Staff ID"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#111317] border border-[#2E3442] hover:border-[#F97316] text-[11px] font-mono font-semibold text-[#FB923C] cursor-pointer"
                          >
                            {rec.staffId}
                            {copiedStaffId === rec.staffId ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3 text-[#9CA3AF]" />
                            )}
                          </button>
                          <StatusBadge value={rec.registrationStatus} />
                          <StatusBadge value={accountLabel} />
                          {isOwner && <StatusBadge value={salType} />}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#9CA3AF]">
                          <span className="text-[#D1D5DB] font-medium">{rec.designation}</span>
                          <span className="inline-flex items-center gap-1">
                            <Mail className="w-3 h-3 text-[#6B7280]" /> {rec.email}
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Phone className="w-3 h-3 text-[#6B7280]" /> {rec.phone}
                          </span>
                          {rec.joiningDate && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Calendar className="w-3 h-3 text-[#6B7280]" /> Joined{' '}
                              {formatDate(rec.joiningDate)}
                            </span>
                          )}
                          {isOwner && (
                            <span className="text-[#FB923C] font-semibold tabular-nums">
                              {salType === 'HOURLY'
                                ? `${formatCurrency(salAmount)}/hr`
                                : `${formatCurrency(salAmount)}/mo`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setProfileTarget(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#272C37] bg-[#111317] hover:border-[#F97316] text-xs font-semibold text-[#F8FAFC] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#F97316]" /> View Profile
                      </button>

                      {isOwner && !isSelf && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === rec.id}
                            onClick={() => openEditModal(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#272C37] bg-[#1B1F28] hover:bg-[#232834] text-xs font-semibold text-[#F8FAFC] cursor-pointer disabled:opacity-50"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#F97316]" /> Edit
                          </button>

                          {rec.registrationStatus === 'PENDING_REGISTRATION' && (
                            <>
                              <button
                                type="button"
                                disabled={busyId === rec.id}
                                onClick={() => handleResendOtp(rec)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#272C37] bg-[#1B1F28] hover:bg-[#232834] text-xs font-semibold text-[#F8FAFC] cursor-pointer disabled:opacity-50"
                              >
                                <Send className="w-3.5 h-3.5 text-[#F97316]" /> Resend OTP
                              </button>
                              <button
                                type="button"
                                disabled={busyId === rec.id}
                                onClick={() => handleRevokeInvitation(rec)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/12 hover:bg-rose-500/20 text-xs font-semibold text-rose-400 cursor-pointer disabled:opacity-50"
                              >
                                <Ban className="w-3.5 h-3.5" /> Revoke
                              </button>
                            </>
                          )}

                          {rec.registrationStatus === 'ACTIVE' && (
                            <>
                              <button
                                type="button"
                                disabled={busyId === rec.id}
                                onClick={() => handleToggleStatus(rec)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                                  rec.isActive
                                    ? 'border-rose-500/30 bg-rose-500/12 text-rose-400 hover:bg-rose-500/20'
                                    : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-400 hover:bg-emerald-500/20'
                                }`}
                              >
                                {rec.isActive ? 'Deactivate' : 'Reactivate'}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === rec.id}
                                onClick={() => handleResetAccess(rec)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/12 hover:bg-amber-500/20 text-xs font-semibold text-amber-300 cursor-pointer disabled:opacity-50"
                              >
                                <RotateCcw className="w-3.5 h-3.5" /> Reset Access
                              </button>
                            </>
                          )}

                          {rec.registrationStatus === 'REVOKED' && (
                            <button
                              type="button"
                              disabled={busyId === rec.id}
                              onClick={() => handleResetAccess(rec)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#F97316]/40 bg-[#F97316]/12 hover:bg-[#F97316]/20 text-xs font-semibold text-[#FB923C] cursor-pointer disabled:opacity-50"
                            >
                              <RefreshCw className="w-3.5 h-3.5" /> Re-Invite
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Task Management */}
      {activeTab === 'TASKS' && canUpdateTasks && (
        <StaffTasksTab
          isOwner={isOwner}
          canUpdateAssigned={canUpdateTasks}
          staffRecords={records}
          onNotify={notify}
          onRefreshSummary={loadSummary}
        />
      )}

      {/* TAB 3: Salary Management (Owner Only) */}
      {activeTab === 'SALARY' && isOwner && (
        <StaffSalaryTab onNotify={notify} onRefreshSummary={loadSummary} />
      )}

      {/* TAB 4: Performance Analytics (Owner Only) */}
      {activeTab === 'PERFORMANCE' && isOwner && <StaffPerformanceTab onNotify={notify} />}

      {/* TAB 5: Activity Logs (Owner Only) */}
      {activeTab === 'ACTIVITY' && isOwner && (
        <StaffActivityTab staffRecords={records} onNotify={notify} />
      )}

      {/* TAB 6: Permissions RBAC Matrix (Owner Only) */}
      {activeTab === 'PERMISSIONS' && isOwner && (
        <StaffPermissionsTab
          records={records}
          busyId={busyId}
          onTogglePermission={handleTogglePermission}
        />
      )}

      {/* Individual Staff Profile Modal */}
      <Modal
        open={Boolean(profileTarget)}
        onClose={() => setProfileTarget(null)}
        title={profileTarget?.fullName ?? ''}
        subtitle={
          profileTarget
            ? `${profileTarget.staffId} • ${profileTarget.designation}`
            : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {profileTarget && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#111317] border border-[#272C37] p-4">
              <div className="flex items-center gap-3.5">
                <Avatar
                  name={profileTarget.fullName}
                  src={profileTarget.profilePhotoUrl ?? undefined}
                  size="xl"
                  accentRing
                />
                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-base font-bold text-[#F8FAFC]">
                      {profileTarget.fullName}
                    </span>
                    <StatusBadge value={profileTarget.registrationStatus} />
                    <StatusBadge value={profileTarget.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </div>
                  <div className="text-[#9CA3AF]">
                    Staff ID: <span className="font-mono text-[#FB923C]">{profileTarget.staffId}</span> •{' '}
                    Joined {profileTarget.joiningDate ? formatDate(profileTarget.joiningDate) : '—'}
                  </div>
                </div>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    const target = profileTarget;
                    setProfileTarget(null);
                    openEditModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#272C37] bg-[#1B1F28] hover:border-[#F97316] text-xs font-semibold text-[#F8FAFC] cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#F97316]" /> Edit Profile
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border border-[#272C37] bg-[#111317] p-3.5 text-xs">
              <div>
                <div className="text-[11px] text-[#6B7280]">Email</div>
                <div className="font-medium text-[#F8FAFC]">{profileTarget.email}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#6B7280]">Phone</div>
                <div className="font-medium text-[#F8FAFC] tabular-nums">{profileTarget.phone}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#6B7280]">Designation</div>
                <div className="font-medium text-[#F8FAFC]">{profileTarget.designation}</div>
              </div>
              {isOwner && (
                <div>
                  <div className="text-[11px] text-[#6B7280]">Compensation Plan</div>
                  <div className="font-semibold text-[#FB923C] tabular-nums">
                    {(profileTarget.salaryType || 'MONTHLY') === 'HOURLY'
                      ? `${formatCurrency(profileTarget.hourlyRate ?? 0)} / hour`
                      : `${formatCurrency(profileTarget.baseSalary ?? 0)} / month`}
                  </div>
                </div>
              )}
              {profileTarget.notes && (
                <div className="sm:col-span-2 pt-2 border-t border-[#222631]">
                  <div className="text-[11px] text-[#6B7280]">Notes</div>
                  <div className="text-[#D1D5DB]">{profileTarget.notes}</div>
                </div>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF] mb-2">
                Permissions ({profileTarget.permissions.length})
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {profileTarget.permissions.length === 0 ? (
                  <span className="text-xs text-[#6B7280]">No permissions assigned.</span>
                ) : (
                  profileTarget.permissions.map((p) => (
                    <span
                      key={p}
                      className="px-2 py-1 rounded-md bg-[#111317] border border-[#272C37] font-mono text-[11px] text-[#D1D5DB]"
                    >
                      {p}
                    </span>
                  ))
                )}
              </div>
            </div>

            {isOwner && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF] mb-2">
                  Recent Staff Activity
                </h4>
                {profileLogsLoading ? (
                  <div className="text-xs text-[#9CA3AF] p-3 rounded-lg bg-[#111317] border border-[#272C37]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1.5 text-[#F97316]" /> Loading activity...
                  </div>
                ) : profileLogs.length === 0 ? (
                  <div className="text-xs text-[#9CA3AF] p-3 rounded-lg bg-[#111317] border border-[#272C37]">
                    No individual activity recorded yet.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {profileLogs.map((log) => (
                      <div
                        key={log.id}
                        className="rounded-lg bg-[#111317] border border-[#272C37] px-3 py-2 text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#FB923C] mr-2">
                            {log.actionType.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[#D1D5DB]">{log.description}</span>
                        </div>
                        <span className="text-[11px] text-[#6B7280] tabular-nums shrink-0">
                          {log.createdAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Create Staff Record Modal */}
      <Modal
        open={createOpen}
        onClose={() => !creating && setCreateOpen(false)}
        title="Add & Invite Staff Member"
        subtitle="Generates a unique Staff ID and sends an email verification OTP for single-use registration."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {createError && (
            <div className="p-2.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-xs text-rose-400">
              {createError}
            </div>
          )}

          <div className="flex items-center gap-3.5">
            <Avatar
              name={createForm.fullName || 'New Staff'}
              src={createForm.profilePhotoUrl || undefined}
              size="lg"
              accentRing
            />
            <div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#272C37] bg-[#111317] hover:border-[#F97316] text-xs font-semibold text-[#F8FAFC] cursor-pointer">
                <Camera className="w-3.5 h-3.5 text-[#F97316]" />
                Upload Staff Photo
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) =>
                    handlePhotoUpload(
                      e,
                      (url) => setCreateForm((p) => ({ ...p, profilePhotoUrl: url })),
                      setCreatePhotoErr
                    )
                  }
                />
              </label>
              {createPhotoErr && <p className="text-xs text-rose-400 mt-1">{createPhotoErr}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Full Name *</label>
              <input
                required
                disabled={creating}
                value={createForm.fullName}
                onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })}
                placeholder="e.g. Ankit Verma"
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Designation *</label>
              <input
                required
                disabled={creating}
                value={createForm.designation}
                onChange={(e) => setCreateForm({ ...createForm, designation: e.target.value })}
                placeholder="e.g. Floor Manager / Trainer"
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Work Email *</label>
              <input
                type="email"
                required
                disabled={creating}
                value={createForm.email}
                onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                placeholder="ankit@yourgym.com"
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Phone Number *</label>
              <input
                required
                disabled={creating}
                value={createForm.phone}
                onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                placeholder="+91 98XXXXXXXX"
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Joining Date</label>
              <input
                type="date"
                disabled={creating}
                value={createForm.joiningDate}
                onChange={(e) => setCreateForm({ ...createForm, joiningDate: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Salary Type</label>
                <select
                  disabled={creating}
                  value={createForm.salaryType}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, salaryType: e.target.value as SalaryType })
                  }
                  className="w-full h-10 px-2 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="HOURLY">Hourly</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                  {createForm.salaryType === 'HOURLY' ? 'Hourly Rate (₹)' : 'Base Salary (₹)'}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={creating}
                  value={createForm.salaryMajor}
                  onChange={(e) => setCreateForm({ ...createForm, salaryMajor: e.target.value })}
                  placeholder="15000"
                  className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-2">
              Assign Initial Permissions
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
              {ALL_PERMISSIONS.map((perm) => (
                <label
                  key={perm.key}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#D1D5DB] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={creating}
                      checked={createForm.permissions.includes(perm.key)}
                      onChange={() => toggleCreatePerm(perm.key)}
                      className="accent-[#F97316]"
                    />
                    {perm.label}
                  </span>
                  <span className="text-[10px] font-mono text-[#6B7280]">{perm.key}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={creating}
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#272C37] text-xs font-semibold text-[#9CA3AF] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-xs font-semibold cursor-pointer inline-flex items-center gap-2"
            >
              {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {creating ? 'Creating & Sending OTP...' : 'Save & Generate Staff ID'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Staff Details Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => !editing && setEditTarget(null)}
        title={`Edit Staff • ${editTarget?.staffId ?? ''}`}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleEditSubmit} className="space-y-3.5">
          {editError && (
            <div className="p-2.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-xs text-rose-400">
              {editError}
            </div>
          )}

          <div className="flex items-center gap-3.5">
            <Avatar
              name={editForm.fullName || 'Staff'}
              src={editForm.profilePhotoUrl || undefined}
              size="lg"
              accentRing
            />
            <div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#272C37] bg-[#111317] hover:border-[#F97316] text-xs font-semibold text-[#F8FAFC] cursor-pointer">
                <Camera className="w-3.5 h-3.5 text-[#F97316]" />
                Update Photo
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) =>
                    handlePhotoUpload(
                      e,
                      (url) => setEditForm((p) => ({ ...p, profilePhotoUrl: url })),
                      setEditPhotoErr
                    )
                  }
                />
              </label>
              {editPhotoErr && <p className="text-xs text-rose-400 mt-1">{editPhotoErr}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Full Name *</label>
              <input
                required
                disabled={editing}
                value={editForm.fullName}
                onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Designation *</label>
              <input
                required
                disabled={editing}
                value={editForm.designation}
                onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Email *</label>
              <input
                type="email"
                required
                disabled={editing}
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Phone *</label>
              <input
                required
                disabled={editing}
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Joining Date</label>
              <input
                type="date"
                disabled={editing}
                value={editForm.joiningDate}
                onChange={(e) => setEditForm({ ...editForm, joiningDate: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Salary Type</label>
                <select
                  disabled={editing}
                  value={editForm.salaryType}
                  onChange={(e) =>
                    setEditForm({ ...editForm, salaryType: e.target.value as SalaryType })
                  }
                  className="w-full h-10 px-2 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="HOURLY">Hourly</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                  {editForm.salaryType === 'HOURLY' ? 'Hourly (₹)' : 'Monthly (₹)'}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={editing}
                  value={editForm.salaryMajor}
                  onChange={(e) => setEditForm({ ...editForm, salaryMajor: e.target.value })}
                  className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Notes</label>
            <input
              disabled={editing}
              value={editForm.notes}
              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
              placeholder="Shift schedule, certifications, or notes..."
              className="w-full h-9 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={editing}
              onClick={() => setEditTarget(null)}
              className="px-4 py-2 rounded-lg border border-[#272C37] text-xs font-semibold text-[#9CA3AF] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editing}
              className="px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-xs font-semibold cursor-pointer inline-flex items-center gap-2"
            >
              {editing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Changes
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
