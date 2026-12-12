import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  IndianRupee,
  Loader2,
  Mail,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { useGymFlow } from '../context/GymFlowContext';
import { Avatar } from '../components/Avatar';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import {
  downloadPaymentReceiptPdfApi,
  getPaymentStatsApi,
  listAuditLogsApi,
  listPaymentsApi,
  type DateRangePreset,
} from '../services/gymOpsApi';
import { getEmailSenderInfoApi, type EmailSenderInfo } from '../services/notificationApi';
import type {
  AuditLogEntry,
  Member,
  Membership,
  PaymentDashboardStats,
  PaymentEntry,
  PaymentMethod,
} from '../types/gymflow';
import { formatCurrency, formatDate } from '../utils/format';

function createIdempotencyKey(): string {
  return `pay_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export const PaymentsPage: React.FC = () => {
  const {
    gym,
    members,
    memberships,
    isOwner,
    hasPermission,
    recordPayment,
    reversePayment,
    sendCustomFeeEmail,
  } = useGymFlow();

  const canCreate = isOwner || hasPermission('payments.create');
  const canView = isOwner || hasPermission('payments.view') || canCreate;

  const [tab, setTab] = useState<'LEDGER' | 'PENDING_DUES' | 'AUDIT'>('LEDGER');
  const [datePreset, setDatePreset] = useState<DateRangePreset>('ALL');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  // Server-fetched real database records
  const [stats, setStats] = useState<PaymentDashboardStats | null>(null);
  const [transactions, setTransactions] = useState<PaymentEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    type: 'ok' | 'err';
    text: string;
    receiptPayment?: PaymentEntry;
  } | null>(null);

  // Record Payment Modal
  const [recordOpen, setRecordOpen] = useState(false);
  const [presetCollectMode, setPresetCollectMode] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [selectedMembershipId, setSelectedMembershipId] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [referenceId, setReferenceId] = useState('');
  const [notes, setNotes] = useState('');
  const [idemKey, setIdemKey] = useState(createIdempotencyKey);
  const [recordError, setRecordError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // View Details & Owner Reversal Modals
  const [detailTarget, setDetailTarget] = useState<PaymentEntry | null>(null);
  const [reverseTarget, setReverseTarget] = useState<PaymentEntry | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseConfirmStep, setReverseConfirmStep] = useState(false);
  const [reverseError, setReverseError] = useState('');
  const [reversing, setReversing] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [senderInfo, setSenderInfo] = useState<EmailSenderInfo | null>(null);
  const [mailTarget, setMailTarget] = useState<{ ms: Membership; member: Member } | null>(null);
  const [mailSubject, setMailSubject] = useState('');
  const [mailMessage, setMailMessage] = useState('');
  const [mailError, setMailError] = useState('');
  const [sendingMail, setSendingMail] = useState(false);

  useEffect(() => {
    let active = true;
    getEmailSenderInfoApi().then((res) => {
      if (active && res.ok && res.data) {
        setSenderInfo(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'ACTIVE'),
    [members]
  );

  const pendingMemberships = useMemo(
    () => memberships.filter((m) => m.remainingBalance > 0 && m.status !== 'CANCELLED'),
    [memberships]
  );

  const fetchPaymentsData = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    try {
      const [txRes, statsRes, auditRes] = await Promise.all([
        listPaymentsApi({
          search,
          method: methodFilter,
          statusFilter,
          rangePreset: datePreset,
          startDate: datePreset === 'CUSTOM' ? customStart : undefined,
          endDate: datePreset === 'CUSTOM' ? customEnd : undefined,
          sortOrder,
        }),
        isOwner
          ? getPaymentStatsApi({
              rangePreset: datePreset,
              startDate: datePreset === 'CUSTOM' ? customStart : undefined,
              endDate: datePreset === 'CUSTOM' ? customEnd : undefined,
            })
          : Promise.resolve(null),
        isOwner ? listAuditLogsApi() : Promise.resolve(null),
      ]);
      if (txRes.ok && txRes.data) setTransactions(txRes.data);
      if (statsRes?.ok && statsRes.data) setStats(statsRes.data);
      if (auditRes?.ok && auditRes.data) setAuditLogs(auditRes.data);
    } finally {
      setLoading(false);
    }
  }, [
    canView,
    isOwner,
    search,
    methodFilter,
    statusFilter,
    datePreset,
    customStart,
    customEnd,
    sortOrder,
  ]);

  useEffect(() => {
    fetchPaymentsData();
  }, [fetchPaymentsData]);

  const getMember = (memberId: string) => members.find((m) => m.id === memberId);

  const searchableMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return activeMembers.filter((m) => {
      const hasPayableMs = memberships.some(
        (ms) => ms.memberId === m.id && ms.status !== 'CANCELLED' && ms.remainingBalance > 0
      );
      if (!hasPayableMs) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q)
      );
    });
  }, [activeMembers, memberships, memberSearch]);

  const memberMemberships = useMemo(
    () =>
      memberships.filter(
        (ms) =>
          ms.memberId === selectedMemberId &&
          ms.status !== 'CANCELLED' &&
          ms.remainingBalance > 0
      ),
    [memberships, selectedMemberId]
  );

  const activeMs = useMemo(
    () =>
      memberMemberships.find((ms) => ms.id === selectedMembershipId) ??
      memberMemberships[0] ??
      null,
    [memberMemberships, selectedMembershipId]
  );

  const enteredMinor = amountMajor ? Math.round(Number(amountMajor) * 100) : 0;
  const remainingAfter = activeMs ? Math.max(0, activeMs.remainingBalance - enteredMinor) : 0;

  const openRecordModal = (presetMembershipId?: string) => {
    setRecordError('');
    setIdemKey(createIdempotencyKey());
    setMemberSearch('');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setMethod('UPI');
    setReferenceId('');
    setNotes('');

    if (presetMembershipId) {
      const ms = memberships.find((m) => m.id === presetMembershipId);
      if (ms) {
        setPresetCollectMode(true);
        setSelectedMemberId(ms.memberId);
        setSelectedMembershipId(ms.id);
        setAmountMajor(String(ms.remainingBalance / 100));
        setRecordOpen(true);
        return;
      }
    }

    setPresetCollectMode(false);
    const firstPayable = pendingMemberships[0];
    setSelectedMemberId(firstPayable?.memberId ?? '');
    setSelectedMembershipId(firstPayable?.id ?? '');
    setAmountMajor(firstPayable ? String(firstPayable.remainingBalance / 100) : '');
    setRecordOpen(true);
  };

  const handleMemberSelect = (memberId: string) => {
    setSelectedMemberId(memberId);
    const ms = memberships.find(
      (m) => m.memberId === memberId && m.status !== 'CANCELLED' && m.remainingBalance > 0
    );
    setSelectedMembershipId(ms?.id ?? '');
    setAmountMajor(ms ? String(ms.remainingBalance / 100) : '');
    setRecordError('');
  };

  const handleRecordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setRecordError('');

    if (!activeMs) {
      setRecordError('Please select a member with a remaining balance.');
      return;
    }
    const parsedMinor = Math.round(Number(amountMajor) * 100);
    if (!Number.isFinite(parsedMinor) || parsedMinor <= 0) {
      setRecordError('Payment amount must be greater than zero.');
      return;
    }
    if (parsedMinor > activeMs.remainingBalance) {
      setRecordError(
        `Payment cannot exceed remaining balance (${formatCurrency(activeMs.remainingBalance)}).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await recordPayment({
        memberId: activeMs.memberId,
        membershipId: activeMs.id,
        amount: parsedMinor,
        method,
        paymentDate,
        referenceId: referenceId.trim() || undefined,
        notes: notes.trim() || undefined,
        idempotencyKey: idemKey,
      });

      if (!res.ok || !res.payment) {
        setRecordError(res.error ?? 'Failed to record payment.');
        return;
      }

      setRecordOpen(false);
      setBanner({
        type: 'ok',
        text: `Recorded ${formatCurrency(res.payment.amount)} (${res.payment.transactionId}) for ${res.payment.memberName}. Remaining balance: ${formatCurrency(res.payment.remainingBalanceAfter)}.`,
        receiptPayment: res.payment,
      });
      await fetchPaymentsData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadReceipt = async (payment: PaymentEntry) => {
    setDownloadingId(payment.id);
    try {
      const res = await downloadPaymentReceiptPdfApi(payment.id, payment.receiptNumber);
      if (!res.ok) {
        setBanner({ type: 'err', text: res.error ?? 'Failed to download receipt.' });
      }
    } finally {
      setDownloadingId(null);
    }
  };

  const handleReverseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget || reversing) return;
    setReverseError('');
    if (reverseReason.trim().length < 5) {
      setReverseError('Provide a mandatory reversal reason (at least 5 characters).');
      return;
    }
    if (!reverseConfirmStep) {
      setReverseConfirmStep(true);
      return;
    }

    setReversing(true);
    try {
      const res = await reversePayment(reverseTarget.id, reverseReason.trim());
      if (!res.ok || !res.payment) {
        setReverseError(res.error ?? 'Failed to reverse transaction.');
        return;
      }
      setReverseTarget(null);
      setDetailTarget(null);
      setReverseReason('');
      setReverseConfirmStep(false);
      setBanner({
        type: 'ok',
        text: `Authorized reversal ${res.payment.transactionId} (${formatCurrency(res.payment.amount)}). Audit log recorded and member balance restored.`,
      });
      await fetchPaymentsData();
    } finally {
      setReversing(false);
    }
  };

  const openMailModal = (ms: Membership, member: Member) => {
    if (!member.email) {
      setBanner({
        type: 'err',
        text: `${member.fullName} does not have an email address on file.`,
      });
      return;
    }
    const isOverdue = ms.paymentStatus === 'OVERDUE';
    const dueLabel = ms.paymentDueDate ? formatDate(ms.paymentDueDate) : 'N/A';
    setMailTarget({ ms, member });
    setMailError('');
    setMailSubject(
      `${gym.name} — ${isOverdue ? 'Overdue' : 'Pending'} Fee Reminder (${ms.planName})`
    );
    setMailMessage(
      `Hello ${member.fullName},\n\n` +
        `This is a reminder regarding your ${isOverdue ? 'overdue' : 'pending'} membership balance for ${ms.planName}.\n` +
        `• Remaining Balance: ${formatCurrency(ms.remainingBalance)}\n` +
        `• Total Fee: ${formatCurrency(ms.totalFee)} (Paid: ${formatCurrency(ms.amountPaid)})\n` +
        `• Payment Due Date: ${dueLabel}\n\n` +
        `Please settle the remaining amount at the front desk at your earliest convenience.\n\n` +
        `Thank you!`
    );
  };

  const handleSendCustomMail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mailTarget || sendingMail) return;
    const { ms, member } = mailTarget;
    if (!member.email) {
      setMailError('Member has no email address.');
      return;
    }
    if (mailSubject.trim().length < 2 || mailMessage.trim().length < 4) {
      setMailError('Please enter both a subject and a message.');
      return;
    }
    setSendingMail(true);
    setMailError('');
    try {
      const res = await sendCustomFeeEmail({
        memberId: member.id,
        membershipId: ms.id,
        memberName: member.fullName,
        memberCode: member.memberCode,
        recipientEmail: member.email.trim(),
        subject: mailSubject.trim(),
        message: mailMessage.trim(),
      });
      if (!res.ok) {
        setMailError(res.message);
        return;
      }
      setMailTarget(null);
      setBanner({
        type: 'ok',
        text: res.message,
      });
    } finally {
      setSendingMail(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
            Payment Management
          </h1>
          <p className="text-sm text-[#9CA3AF]">
            Immutable installment ledger, automatic status tracking, and downloadable PDF receipts.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            disabled={pendingMemberships.length === 0}
            onClick={() => openRecordModal()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-[#111317] text-xs font-semibold cursor-pointer self-start shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Record Payment
          </button>
        )}
      </div>

      {/* Status & Receipt Banner */}
      {banner && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-medium border flex flex-wrap items-center justify-between gap-3 ${
            banner.type === 'ok'
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/12 border-rose-500/30 text-rose-400'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{banner.text}</span>
          </div>
          {banner.receiptPayment && (
            <button
              type="button"
              disabled={downloadingId === banner.receiptPayment.id}
              onClick={() => handleDownloadReceipt(banner.receiptPayment!)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] text-xs font-semibold cursor-pointer"
            >
              {downloadingId === banner.receiptPayment.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Generate Receipt (PDF)
            </button>
          )}
        </div>
      )}

      {/* Owner-Only Financial Dashboard Statistics & Date Filter */}
      {isOwner && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 bg-[#151820] p-1 rounded-lg border border-[#272C37]">
              {(
                [
                  { key: 'ALL', label: 'All Time' },
                  { key: 'TODAY', label: 'Today' },
                  { key: 'WEEK', label: 'This Week' },
                  { key: 'MONTH', label: 'This Month' },
                  { key: 'CUSTOM', label: 'Custom Range' },
                ] as const
              ).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setDatePreset(p.key)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    datePreset === p.key
                      ? 'bg-[#F97316] text-[#111317]'
                      : 'text-[#9CA3AF] hover:text-white hover:bg-[#1E232D]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {datePreset === 'CUSTOM' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Calendar className="w-4 h-4 text-[#F97316]" />
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-[#F8FAFC]"
                />
                <span className="text-[#9CA3AF]">to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-[#F8FAFC]"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-xl bg-[#151820] p-5 border border-[#F97316]/35 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-[#9CA3AF]">
                <span>Total Payments Collected</span>
                <span className="p-2 rounded-lg bg-[#F97316]/15 text-[#F97316]">
                  <IndianRupee className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-bold text-[#F8FAFC] mt-3 tabular-nums">
                {formatCurrency(stats?.totalCollected ?? 0)}
              </div>
              <div className="text-[11px] text-[#9CA3AF] mt-1 tabular-nums">
                Across {stats?.transactionCount ?? 0} ledger entries
              </div>
            </div>

            <div className="rounded-xl bg-[#151820] p-5 border border-[#272C37] shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-[#9CA3AF]">
                <span>Total Pending Amount</span>
                <span className="p-2 rounded-lg bg-amber-500/12 text-amber-400">
                  <Wallet className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-bold text-amber-400 mt-3 tabular-nums">
                {formatCurrency(stats?.totalPendingAmount ?? 0)}
              </div>
              <div className="text-[11px] text-[#9CA3AF] mt-1 tabular-nums">
                {stats?.overdueMembersCount ?? 0} overdue member(s)
              </div>
            </div>

            <div className="rounded-xl bg-[#151820] p-5 border border-[#272C37] shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-[#9CA3AF]">
                <span>Fully Paid Members</span>
                <span className="p-2 rounded-lg bg-emerald-500/12 text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-bold text-emerald-400 mt-3 tabular-nums">
                {stats?.fullyPaidMembersCount ?? 0}
              </div>
              <div className="text-[11px] text-[#9CA3AF] mt-1">
                Zero remaining membership balance
              </div>
            </div>

            <div className="rounded-xl bg-[#151820] p-5 border border-[#272C37] shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-[#9CA3AF]">
                <span>Partially Paid Members</span>
                <span className="p-2 rounded-lg bg-sky-500/12 text-sky-400">
                  <Users className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-bold text-[#F8FAFC] mt-3 tabular-nums">
                {stats?.partiallyPaidMembersCount ?? 0}
              </div>
              <div className="text-[11px] text-[#9CA3AF] mt-1 tabular-nums">
                {stats?.pendingMembersCount ?? 0} with zero paid yet
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5 bg-[#151820] p-1 rounded-lg border border-[#272C37] w-fit">
          <button
            type="button"
            onClick={() => setTab('LEDGER')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
              tab === 'LEDGER'
                ? 'bg-[#F97316] text-[#111317]'
                : 'text-[#9CA3AF] hover:text-white hover:bg-[#1E232D]'
            }`}
          >
            Transactions ({transactions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('PENDING_DUES')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
              tab === 'PENDING_DUES'
                ? 'bg-[#F97316] text-[#111317]'
                : 'text-[#9CA3AF] hover:text-white hover:bg-[#1E232D]'
            }`}
          >
            Pending &amp; Overdue Dues ({pendingMemberships.length})
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setTab('AUDIT')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                tab === 'AUDIT'
                  ? 'bg-[#F97316] text-[#111317]'
                  : 'text-[#9CA3AF] hover:text-white hover:bg-[#1E232D]'
              }`}
            >
              Audit Trail ({auditLogs.length})
            </button>
          )}
        </div>
      </div>

      {/* Ledger Search, Filters, and Sort */}
      {tab === 'LEDGER' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
            <div className="relative lg:col-span-5">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by member name, code, or Transaction ID..."
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#151820] border border-[#272C37] text-sm text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316]"
              />
            </div>
            <div className="lg:col-span-2">
              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
                className="w-full h-10 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC]"
              >
                <option value="ALL">All Methods</option>
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="OTHER">Other</option>
                <option value="CARD">Card</option>
              </select>
            </div>
            <div className="lg:col-span-3">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full h-10 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC]"
              >
                <option value="ALL">All Payment Statuses</option>
                <option value="PAID">Paid</option>
                <option value="PARTIAL">Partially Paid</option>
                <option value="PENDING">Pending</option>
                <option value="OVERDUE">Overdue</option>
                <option value="REVERSED">Reversed</option>
              </select>
            </div>
            <div className="lg:col-span-2">
              <button
                type="button"
                onClick={() => setSortOrder((s) => (s === 'newest' ? 'oldest' : 'newest'))}
                className="w-full h-10 px-3 rounded-lg bg-[#151820] border border-[#272C37] hover:border-[#F97316] text-xs font-semibold text-[#F8FAFC] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-[#F97316]" />
                {sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-[#151820] border border-[#272C37] shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#222631] bg-[#111317]/80 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    <th className="py-3 px-4">Transaction ID</th>
                    <th className="py-3 px-4">Member Name</th>
                    <th className="py-3 px-4 text-right">Amount Received</th>
                    <th className="py-3 px-4">Method</th>
                    <th className="py-3 px-4">Payment Date</th>
                    <th className="py-3 px-4">Recorded By</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222631] text-sm">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-10 px-4 text-center text-xs text-[#9CA3AF]">
                        <Loader2 className="w-4 h-4 animate-spin inline mr-2 text-[#F97316]" />
                        Loading payment transactions...
                      </td>
                    </tr>
                  ) : transactions.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 px-4 text-center text-xs text-[#9CA3AF]">
                        No transactions match your current filters.
                      </td>
                    </tr>
                  ) : (
                    transactions.map((p) => (
                      <tr
                        key={p.id}
                        className={`hover:bg-[#1B1F28] transition-colors ${
                          p.isReversed ? 'opacity-60' : ''
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-mono text-xs font-semibold text-[#FB923C]">
                            {p.transactionId}
                          </div>
                          <div className="font-mono text-[11px] text-[#6B7280]">
                            {p.receiptNumber}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#F8FAFC] flex items-center gap-1.5 flex-wrap">
                            <span>{p.memberName}</span>
                            {p.isDemo && <StatusBadge value={p.demoTag || 'DEMO'} tone="slate" />}
                          </div>
                          <div className="text-xs text-[#9CA3AF]">
                            {p.memberCode} • {p.planName}
                          </div>
                        </td>
                        <td
                          className={`py-3.5 px-4 text-right font-bold tabular-nums ${
                            p.direction === 'INFLOW' ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {p.direction === 'INFLOW' ? '+' : '-'}
                          {formatCurrency(p.amount)}
                          <div className="text-[11px] font-normal text-[#9CA3AF]">
                            Bal: {formatCurrency(p.remainingBalanceAfter)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge value={p.method} />
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#D1D5DB] tabular-nums">
                          {formatDate(p.paymentDate)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#D1D5DB]">
                          <div>{p.recordedByName}</div>
                          {p.recordedByRole && (
                            <div className="text-[11px] text-[#6B7280]">{p.recordedByRole}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center gap-1">
                            {p.entryType === 'REVERSAL' ? (
                              <StatusBadge value="REVERSAL" />
                            ) : p.isReversed ? (
                              <StatusBadge value="REVERSED" />
                            ) : (
                              <StatusBadge value={p.membershipPaymentStatusAfter} />
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailTarget(p)}
                              className="px-2.5 py-1.5 rounded-md border border-[#272C37] bg-[#1B1F28] hover:border-[#F97316] text-xs font-semibold text-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#F97316]" /> Details
                            </button>
                            <button
                              type="button"
                              disabled={downloadingId === p.id}
                              onClick={() => handleDownloadReceipt(p)}
                              title="Generate PDF Receipt"
                              className="px-2.5 py-1.5 rounded-md border border-[#272C37] bg-[#111317] hover:border-[#F97316] text-xs font-semibold text-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                            >
                              {downloadingId === p.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F97316]" />
                              ) : (
                                <Download className="w-3.5 h-3.5 text-[#F97316]" />
                              )}
                              Receipt
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Pending & Overdue Dues Tab */}
      {tab === 'PENDING_DUES' && (
        <div className="rounded-xl bg-[#151820] border border-[#272C37] shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#222631] bg-[#111317]/80 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Due Date / Expiry</th>
                  <th className="py-3 px-4">Payment Status</th>
                  <th className="py-3 px-4 text-right">Total Fee</th>
                  <th className="py-3 px-4 text-right">Paid</th>
                  <th className="py-3 px-4 text-right">Remaining</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222631] text-sm">
                {pendingMemberships.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-xs text-[#9CA3AF]">
                      No pending or overdue membership balances right now.
                    </td>
                  </tr>
                ) : (
                  pendingMemberships.map((ms) => {
                    const member = getMember(ms.memberId);
                    return (
                      <tr key={ms.id} className="hover:bg-[#1B1F28] transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <Avatar
                              name={member?.fullName ?? 'Unknown'}
                              src={member?.profilePhotoUrl}
                              size="sm"
                            />
                            <div>
                              <div className="font-semibold text-[#F8FAFC] flex items-center gap-1.5 flex-wrap">
                                <span>{member?.fullName ?? 'Unknown'}</span>
                                {(member?.isDemo || ms.isDemo) && (
                                  <StatusBadge value={member?.demoTag || ms.demoTag || 'DEMO'} tone="slate" />
                                )}
                              </div>
                              <div className="text-xs text-[#9CA3AF]">{ms.planName}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#D1D5DB] tabular-nums">
                          <div>Due: {ms.paymentDueDate ? formatDate(ms.paymentDueDate) : '—'}</div>
                          <div className="text-[11px] text-[#9CA3AF]">
                            Plan ends: {formatDate(ms.endDate)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge value={ms.paymentStatus} />
                        </td>
                        <td className="py-3.5 px-4 text-right text-xs text-[#9CA3AF] tabular-nums">
                          {formatCurrency(ms.totalFee)}
                        </td>
                        <td className="py-3.5 px-4 text-right text-xs text-emerald-400 tabular-nums">
                          {formatCurrency(ms.amountPaid)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-amber-400 tabular-nums">
                          {formatCurrency(ms.remainingBalance)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {canCreate && member?.status === 'ACTIVE' && (
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={!member?.email}
                                onClick={() => member && openMailModal(ms, member)}
                                title={
                                  member?.email
                                    ? `Compose email to ${member.email}`
                                    : 'Member has no email address on file'
                                }
                                aria-label={`Compose fee reminder email to ${member?.fullName ?? 'member'}`}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#272C37] bg-[#111317] hover:border-[#F97316] hover:text-[#FB923C] disabled:opacity-45 disabled:cursor-not-allowed text-[#D1D5DB] cursor-pointer transition-colors"
                              >
                                <Mail className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openRecordModal(ms.id)}
                                className="px-3 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] text-xs font-semibold cursor-pointer"
                              >
                                Collect
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Owner-Only Audit Trail Tab */}
      {tab === 'AUDIT' && isOwner && (
        <div className="rounded-xl bg-[#151820] border border-[#272C37] shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#222631] bg-[#111317]/80 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Authorized By</th>
                  <th className="py-3 px-4">Details &amp; Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222631] text-xs">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 px-4 text-center text-[#9CA3AF]">
                      No audit entries recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#1B1F28]">
                      <td className="py-3 px-4 text-[#9CA3AF] tabular-nums">
                        {log.createdAt.slice(0, 19).replace('T', ' ')}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          value={log.action}
                          tone={log.action === 'PAYMENT_REVERSED' ? 'red' : 'green'}
                        />
                      </td>
                      <td className="py-3 px-4 text-[#F8FAFC]">
                        {log.actorName} <span className="text-[#9CA3AF]">({log.actorRole})</span>
                      </td>
                      <td className="py-3 px-4 text-[#D1D5DB]">
                        {log.reason && <div className="text-rose-300">Reason: {log.reason}</div>}
                        <div className="font-mono text-[11px] text-[#9CA3AF]">
                          TXN: {String(log.details?.transactionId || log.details?.reversalTransactionId || '—')}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Record New / Collect Payment Modal */}
      <Modal
        open={recordOpen}
        onClose={() => !submitting && setRecordOpen(false)}
        title={
          presetCollectMode && selectedMemberId
            ? `Collect Payment — ${getMember(selectedMemberId)?.fullName ?? 'Member'}`
            : 'Record New Payment'
        }
        subtitle={
          presetCollectMode && activeMs
            ? `${getMember(selectedMemberId)?.memberCode ?? ''} • ${activeMs.planName}`
            : "Creates an immutable payment transaction and updates the member's remaining balance."
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleRecordSubmit} className="space-y-3.5">
          {recordError && (
            <div className="p-2.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-xs text-rose-400">
              {recordError}
            </div>
          )}

          {presetCollectMode && selectedMemberId && activeMs ? (
            (() => {
              const targetMember = getMember(selectedMemberId);
              return (
                <div className="rounded-lg bg-[#111317] border border-[#272C37] p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Avatar
                      name={targetMember?.fullName ?? 'Member'}
                      src={targetMember?.profilePhotoUrl}
                      size="md"
                      accentRing
                    />
                    <div className="space-y-0.5 text-xs">
                      <div className="font-semibold text-[#F8FAFC] flex items-center gap-1.5 flex-wrap">
                        <span>{targetMember?.fullName ?? 'Unknown'}</span>
                        {targetMember?.isDemo && (
                          <StatusBadge value={targetMember.demoTag || 'DEMO'} tone="slate" />
                        )}
                      </div>
                      <div className="text-[11px] text-[#9CA3AF] tabular-nums">
                        {targetMember?.memberCode} • {targetMember?.phone}
                        {targetMember?.email ? ` • ${targetMember.email}` : ''}
                      </div>
                      <div className="text-[11px] text-[#D1D5DB] tabular-nums">
                        Plan: <span className="font-medium text-white">{activeMs.planName}</span> • Due:{' '}
                        {activeMs.paymentDueDate ? formatDate(activeMs.paymentDueDate) : '—'}
                      </div>
                    </div>
                  </div>
                  <StatusBadge value={activeMs.paymentStatus} />
                </div>
              );
            })()
          ) : (
            <>
              {/* Searchable Member Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#D1D5DB]">
                  Select Member (Searchable) *
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Type member name, GF code, or phone..."
                    className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316]"
                  />
                </div>
                <select
                  required
                  value={selectedMemberId}
                  onChange={(e) => handleMemberSelect(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
                >
                  <option value="">-- Choose active member with pending balance --</option>
                  {searchableMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({m.memberCode}) • {m.phone}
                    </option>
                  ))}
                </select>
              </div>

              {memberMemberships.length > 1 && (
                <div>
                  <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                    Membership Record
                  </label>
                  <select
                    value={activeMs?.id ?? ''}
                    onChange={(e) => {
                      const ms = memberMemberships.find((x) => x.id === e.target.value);
                      setSelectedMembershipId(e.target.value);
                      setAmountMajor(ms ? String(ms.remainingBalance / 100) : '');
                    }}
                    className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
                  >
                    {memberMemberships.map((ms) => (
                      <option key={ms.id} value={ms.id}>
                        {ms.planName} — {formatCurrency(ms.remainingBalance)} remaining
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          {/* Auto-fetched Fee Summary */}
          {activeMs && (
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#111317] border border-[#272C37] p-3">
              <div>
                <div className="text-[11px] text-[#9CA3AF]">Total Fee</div>
                <div className="text-sm font-bold text-[#F8FAFC] tabular-nums">
                  {formatCurrency(activeMs.totalFee)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9CA3AF]">Previously Paid</div>
                <div className="text-sm font-bold text-emerald-400 tabular-nums">
                  {formatCurrency(activeMs.amountPaid)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9CA3AF]">Remaining Balance</div>
                <div className="text-sm font-bold text-amber-400 tabular-nums">
                  {formatCurrency(activeMs.remainingBalance)}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                Amount Received Now (INR) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amountMajor}
                onChange={(e) => setAmountMajor(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm font-semibold text-[#F8FAFC]"
              />
              {activeMs && (
                <div className="text-[11px] text-[#9CA3AF] mt-1 tabular-nums">
                  New Remaining Balance:{' '}
                  <span className="font-semibold text-[#FB923C]">
                    {formatCurrency(remainingAfter)}
                  </span>
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                Payment Method *
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              >
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                Payment Date *
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                Transaction Reference ID (Optional)
              </label>
              <input
                value={referenceId}
                onChange={(e) => setReferenceId(e.target.value)}
                placeholder="UPI UTR / Bank Ref / Cheque #"
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
              Additional Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Installment note or front-desk remarks..."
              className="w-full p-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setRecordOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#272C37] text-xs font-semibold text-[#9CA3AF] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !activeMs}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-xs font-semibold cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {submitting ? 'Saving Transaction...' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Transaction Details & Receipt Modal */}
      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={detailTarget?.transactionId ?? 'Transaction Details'}
        subtitle={
          detailTarget
            ? `Receipt ${detailTarget.receiptNumber} • Recorded on ${formatDate(detailTarget.paymentDate)}`
            : ''
        }
      >
        {detailTarget && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg bg-[#111317] border border-[#272C37] p-4 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[#9CA3AF]">Member</div>
                <div className="font-semibold text-[#F8FAFC] mt-0.5">
                  {detailTarget.memberName} ({detailTarget.memberCode})
                </div>
              </div>
              <div>
                <div className="text-[#9CA3AF]">Plan</div>
                <div className="font-semibold text-[#F8FAFC] mt-0.5">{detailTarget.planName}</div>
              </div>
              <div>
                <div className="text-[#9CA3AF]">Total Membership Fee</div>
                <div className="font-semibold text-[#F8FAFC] mt-0.5 tabular-nums">
                  {formatCurrency(detailTarget.totalFee)}
                </div>
              </div>
              <div>
                <div className="text-[#9CA3AF]">Previously Paid</div>
                <div className="font-semibold text-[#D1D5DB] mt-0.5 tabular-nums">
                  {formatCurrency(detailTarget.previouslyPaid)}
                </div>
              </div>
              <div>
                <div className="text-[#9CA3AF]">Amount in This Entry</div>
                <div
                  className={`font-bold mt-0.5 tabular-nums ${
                    detailTarget.direction === 'INFLOW' ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {detailTarget.direction === 'INFLOW' ? '+' : '-'}
                  {formatCurrency(detailTarget.amount)}
                </div>
              </div>
              <div>
                <div className="text-[#9CA3AF]">Remaining Balance After</div>
                <div className="font-bold text-amber-400 mt-0.5 tabular-nums">
                  {formatCurrency(detailTarget.remainingBalanceAfter)}
                </div>
              </div>
              <div>
                <div className="text-[#9CA3AF]">Method &amp; Ref</div>
                <div className="text-[#F8FAFC] mt-0.5">
                  {detailTarget.method.replace('_', ' ')}
                  {detailTarget.referenceId ? ` • ${detailTarget.referenceId}` : ''}
                </div>
              </div>
              <div>
                <div className="text-[#9CA3AF]">Recorded By</div>
                <div className="text-[#F8FAFC] mt-0.5">
                  {detailTarget.recordedByName} ({detailTarget.recordedByRole})
                </div>
              </div>
            </div>

            {(detailTarget.reversalReason || detailTarget.notes) && (
              <div className="rounded-lg bg-[#111317] border border-[#272C37] p-3 text-[#D1D5DB]">
                <FileText className="w-3.5 h-3.5 text-[#F97316] inline mr-1.5" />
                {detailTarget.reversalReason
                  ? `Reversal Reason: ${detailTarget.reversalReason}`
                  : `Notes: ${detailTarget.notes}`}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {isOwner && detailTarget.entryType === 'PAYMENT' && !detailTarget.isReversed ? (
                <button
                  type="button"
                  onClick={() => {
                    setReverseError('');
                    setReverseReason('');
                    setReverseConfirmStep(false);
                    setReverseTarget(detailTarget);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-500/35 bg-rose-500/12 hover:bg-rose-500/20 text-xs font-semibold text-rose-400 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Authorize Reversal (Owner)
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF]">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  Immutable ledger entry
                </span>
              )}

              <button
                type="button"
                disabled={downloadingId === detailTarget.id}
                onClick={() => handleDownloadReceipt(detailTarget)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] text-xs font-semibold cursor-pointer"
              >
                {downloadingId === detailTarget.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Generate PDF Receipt
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Owner-Only Reversal / Correction Modal with Confirmation Step */}
      <Modal
        open={Boolean(reverseTarget)}
        onClose={() => !reversing && setReverseTarget(null)}
        title="Owner Payment Reversal"
        subtitle="Transactions are never deleted. Reversing creates an immutable REVERSAL entry and audit log."
      >
        <form onSubmit={handleReverseSubmit} className="space-y-3.5">
          {reverseError && (
            <div className="p-2.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-xs text-rose-400">
              {reverseError}
            </div>
          )}
          <div className="rounded-lg bg-rose-500/12 border border-rose-500/30 p-3 text-xs text-rose-300 space-y-1">
            <div>
              Reversing <strong className="text-white">{reverseTarget?.transactionId}</strong> (
              <strong className="tabular-nums text-white">
                {reverseTarget ? formatCurrency(reverseTarget.amount) : ''}
              </strong>{' '}
              via {reverseTarget?.method.replace('_', ' ')}).
            </div>
            <div>This restores the remaining balance on the member&apos;s membership.</div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
              Mandatory Reversal Reason *
            </label>
            <input
              required
              minLength={5}
              value={reverseReason}
              onChange={(e) => {
                setReverseReason(e.target.value);
                setReverseConfirmStep(false);
              }}
              placeholder="e.g. Duplicate UPI entry recorded by mistake"
              className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
            />
          </div>

          {reverseConfirmStep && (
            <div className="rounded-lg bg-amber-500/12 border border-amber-500/35 p-3 text-xs text-amber-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Please confirm: this reversal cannot be undone and will be permanently recorded in the audit log. Click <strong>Confirm Reversal</strong> again to proceed.
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={reversing}
              onClick={() => setReverseTarget(null)}
              className="px-4 py-2 rounded-lg border border-[#272C37] text-xs font-semibold text-[#9CA3AF] hover:text-white cursor-pointer"
            >
              Keep Entry
            </button>
            <button
              type="submit"
              disabled={reversing}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              {reversing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {reversing
                ? 'Reversing...'
                : reverseConfirmStep
                  ? 'Confirm Reversal'
                  : 'Review Reversal'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Compose Fee Reminder Email Modal */}
      <Modal
        open={Boolean(mailTarget)}
        onClose={() => !sendingMail && setMailTarget(null)}
        title="Send Payment Reminder Email"
        subtitle={
          mailTarget
            ? `${mailTarget.member.fullName} (${mailTarget.member.memberCode}) • ${mailTarget.ms.planName}`
            : ''
        }
      >
        {mailTarget && (
          <form onSubmit={handleSendCustomMail} className="space-y-3.5">
            {mailError && (
              <div className="p-2.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-xs text-rose-400">
                {mailError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                  From
                </label>
                <input
                  type="text"
                  readOnly
                  value={senderInfo?.fromHeader || (gym.email ? `${gym.name} <${gym.email}>` : gym.name)}
                  className="w-full h-9 px-3 rounded-lg bg-[#0D0F13] border border-[#272C37] text-xs text-[#9CA3AF] cursor-default focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                  To (Member Email)
                </label>
                <input
                  type="text"
                  readOnly
                  value={`${mailTarget.member.fullName} <${mailTarget.member.email ?? ''}>`}
                  className="w-full h-9 px-3 rounded-lg bg-[#0D0F13] border border-[#272C37] text-xs font-medium text-[#F8FAFC] cursor-default focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                Subject *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={mailSubject}
                onChange={(e) => setMailSubject(e.target.value)}
                placeholder="Write email subject..."
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                Message / Details *
              </label>
              <textarea
                required
                minLength={4}
                maxLength={3000}
                rows={6}
                value={mailMessage}
                onChange={(e) => setMailMessage(e.target.value)}
                placeholder="Write reminder details, payment instructions, or due date note..."
                className="w-full p-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC] leading-relaxed focus:outline-none focus:border-[#F97316]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={sendingMail}
                onClick={() => setMailTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#272C37] text-xs font-semibold text-[#9CA3AF] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingMail}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-xs font-semibold cursor-pointer"
              >
                {sendingMail ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                {sendingMail ? 'Sending...' : 'Send Email'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
