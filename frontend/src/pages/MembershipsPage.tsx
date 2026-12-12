import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2, Mail, Plus, Send } from 'lucide-react';
import { useGymFlow } from '../context/GymFlowContext';
import { Avatar } from '../components/Avatar';
import { Modal } from '../components/Modal';
import { PlanSummaryNote } from '../components/PlanSummaryNote';
import { StatusBadge } from '../components/StatusBadge';
import { getEmailSenderInfoApi, type EmailSenderInfo } from '../services/notificationApi';
import type { Member, Membership, NotificationLog, PaymentMethod } from '../types/gymflow';
import { daysUntil, formatCurrency, formatDate } from '../utils/format';

type ExpiryFilterTab = 'ACTIVE' | 'EXPIRING_3D' | 'EXPIRING_TOMORROW' | 'EXPIRED';

const FILTER_TABS: { key: ExpiryFilterTab; label: string }[] = [
  { key: 'ACTIVE', label: 'Active' },
  { key: 'EXPIRING_3D', label: 'Expiring in 3 Days' },
  { key: 'EXPIRING_TOMORROW', label: 'Expiring Tomorrow' },
  { key: 'EXPIRED', label: 'Expired' },
];

export const MembershipsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    gym,
    members,
    plans,
    memberships,
    hasPermission,
    assignMembership,
    sendCustomFeeEmail,
  } = useGymFlow();

  const canSendMail =
    hasPermission('memberships.edit') ||
    hasPermission('memberships.create') ||
    hasPermission('payments.create') ||
    hasPermission('settings.manage');

  const [statusTab, setStatusTab] = useState<ExpiryFilterTab>('ACTIVE');
  const [assignOpen, setAssignOpen] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [senderInfo, setSenderInfo] = useState<EmailSenderInfo | null>(null);
  const [mailTarget, setMailTarget] = useState<{ ms: Membership; member: Member } | null>(null);
  const [mailSubject, setMailSubject] = useState('');
  const [mailMessage, setMailMessage] = useState('');
  const [mailType, setMailType] = useState<NotificationLog['notificationType']>('EXPIRY_2_DAY');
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

  const [assignForm, setAssignForm] = useState({
    memberId: members[0]?.id ?? '',
    planId: plans[0]?.id ?? '',
    startDate: new Date().toISOString().slice(0, 10),
    initialMajor: '',
    method: 'UPI' as PaymentMethod,
    sendEmailWithBill: true,
  });

  useEffect(() => {
    const requestedPlanId = searchParams.get('planId');
    if (requestedPlanId && plans.some((p) => p.id === requestedPlanId && p.isActive)) {
      setAssignForm((prev) => ({
        ...prev,
        memberId: prev.memberId || members[0]?.id || '',
        planId: requestedPlanId,
      }));
      setAssignOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, plans, members, setSearchParams]);

  useEffect(() => {
    if (!assignForm.memberId && members.length > 0) {
      setAssignForm((prev) => ({ ...prev, memberId: members[0].id }));
    }
  }, [members, assignForm.memberId]);

  const selectedAssignMember = useMemo(
    () => members.find((m) => m.id === assignForm.memberId) ?? null,
    [members, assignForm.memberId]
  );

  const selectedAssignPlan = useMemo(
    () => plans.find((p) => p.id === assignForm.planId) ?? null,
    [plans, assignForm.planId]
  );

  const tabCounts = useMemo(() => {
    const counts: Record<ExpiryFilterTab, number> = {
      ACTIVE: 0,
      EXPIRING_3D: 0,
      EXPIRING_TOMORROW: 0,
      EXPIRED: 0,
    };
    for (const m of memberships) {
      const left = daysUntil(m.endDate);
      const isExpired = m.status === 'EXPIRED' || (m.status === 'ACTIVE' && left < 0);
      if (isExpired) {
        counts.EXPIRED += 1;
        continue;
      }
      if (m.status !== 'ACTIVE') continue;
      counts.ACTIVE += 1;
      if (left >= 0 && left <= 3) counts.EXPIRING_3D += 1;
      if (left === 1) counts.EXPIRING_TOMORROW += 1;
    }
    return counts;
  }, [memberships]);

  const filtered = useMemo(() => {
    return memberships.filter((m) => {
      const left = daysUntil(m.endDate);
      const isExpired = m.status === 'EXPIRED' || (m.status === 'ACTIVE' && left < 0);
      if (statusTab === 'EXPIRED') return isExpired;
      if (isExpired || m.status !== 'ACTIVE') return false;
      if (statusTab === 'EXPIRING_3D') return left >= 0 && left <= 3;
      if (statusTab === 'EXPIRING_TOMORROW') return left === 1;
      return true;
    });
  }, [memberships, statusTab]);

  const getMember = (memberId: string) => members.find((m) => m.id === memberId);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await assignMembership({
        memberId: assignForm.memberId,
        planId: assignForm.planId,
        startDate: assignForm.startDate,
        initialAmount: assignForm.initialMajor ? Math.round(Number(assignForm.initialMajor) * 100) : 0,
        method: assignForm.method,
        sendEmailWithBill: Boolean(selectedAssignMember?.email) && assignForm.sendEmailWithBill,
      });
      if (!res.ok) {
        setError(res.error ?? 'Failed to assign membership');
        return;
      }
      setBanner({ ok: true, text: res.emailNotice ?? 'Membership assigned successfully.' });
      setAssignOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const openMailModal = (ms: Membership, member: Member) => {
    if (!member.email) {
      setBanner({
        ok: false,
        text: `${member.fullName} does not have an email address on file.`,
      });
      return;
    }
    const left = daysUntil(ms.endDate);
    const isExpired = ms.status === 'EXPIRED' || (ms.status === 'ACTIVE' && left < 0);

    let subj = `${gym.name} — Membership Update (${ms.planName})`;
    let msg =
      `Hello ${member.fullName},\n\n` +
      `Here is an update regarding your ${ms.planName} membership (valid until ${formatDate(ms.endDate)}).\n\n` +
      `Thank you!`;
    let nType: NotificationLog['notificationType'] = 'EXPIRY_7_DAY';

    if (isExpired) {
      nType = 'EXPIRED';
      subj = `${gym.name} — Membership Expired Notice (${ms.planName})`;
      msg =
        `Hello ${member.fullName},\n\n` +
        `Your ${ms.planName} membership expired on ${formatDate(ms.endDate)}.\n` +
        `Visit the front desk to renew your plan and continue uninterrupted access on the training floor.\n\n` +
        `Thank you!`;
    } else if (left >= 0 && left <= 3) {
      nType = left === 0 ? 'EXPIRY_DAY' : 'EXPIRY_2_DAY';
      const timing =
        left === 0 ? 'Expires Today' : left === 1 ? 'Expires Tomorrow' : `Expiring in ${left} Days`;
      subj = `${gym.name} — Membership ${timing} (${ms.planName})`;
      msg =
        `Hello ${member.fullName},\n\n` +
        `This is a reminder that your ${ms.planName} membership ${
          left === 0
            ? 'expires today'
            : left === 1
              ? 'expires tomorrow'
              : `is expiring in ${left} days`
        } (${formatDate(ms.endDate)}).\n` +
        `Please renew at the front desk to continue uninterrupted gym access.\n\n` +
        `Thank you!`;
    }

    setMailType(nType);
    setMailTarget({ ms, member });
    setMailSubject(subj);
    setMailMessage(msg);
    setMailError('');
  };

  const handleSendMail = async (e: React.FormEvent) => {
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
        notificationType: mailType,
      });
      if (!res.ok) {
        setMailError(res.message);
        return;
      }
      setMailTarget(null);
      setBanner({ ok: true, text: res.message });
    } finally {
      setSendingMail(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">Memberships</h1>
          <p className="text-sm text-[#9CA3AF]">
            Every renewal creates a separate historical membership record. Status is independent of payment.
          </p>
        </div>
        {hasPermission('memberships.create') ? (
          <button
            type="button"
            onClick={() => {
              setError('');
              setAssignOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] text-xs font-semibold cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            Assign Membership
          </button>
        ) : (
          <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-300 self-start">
            Read-only access: Gym Owner must enable <span className="font-mono">memberships.create</span> in Staff &amp; Access to assign plans.
          </div>
        )}
      </div>

      {/* Tabs */}
      {banner && (
        <div
          className={`rounded-lg px-4 py-2.5 text-xs font-medium border ${
            banner.ok
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
              : 'bg-amber-500/12 border-amber-500/30 text-amber-300'
          }`}
        >
          {banner.text}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5 bg-[#151820] p-1 rounded-lg border border-[#272C37] w-fit">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatusTab(tab.key)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
              statusTab === tab.key
                ? 'bg-[#F97316] text-[#111317]'
                : 'text-[#9CA3AF] hover:text-white hover:bg-[#1E232D]'
            }`}
          >
            {tab.label} ({tabCounts[tab.key]})
          </button>
        ))}
      </div>

      <div className="rounded-xl bg-[#151820] border border-[#272C37] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#222631] bg-[#111317]/80 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                <th className="py-3 px-4">Member &amp; Plan</th>
                <th className="py-3 px-4">Validity</th>
                <th className="py-3 px-4">Membership</th>
                <th className="py-3 px-4">Payment</th>
                {statusTab !== 'ACTIVE' && <th className="py-3 px-4 text-right">Mail</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222631] text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={statusTab !== 'ACTIVE' ? 5 : 4}
                    className="py-10 px-4 text-center text-xs text-[#9CA3AF]"
                  >
                    No memberships found for this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((ms) => {
                const member = getMember(ms.memberId);
                return (
                  <tr key={ms.id} className="hover:bg-[#1B1F28] transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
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
                          <div className="text-xs text-[#9CA3AF]">
                            {ms.planName}
                            {ms.renewedFromMembershipId && ' • Renewed'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#D1D5DB] tabular-nums">
                      <div>
                        {formatDate(ms.startDate)} → {formatDate(ms.endDate)}
                      </div>
                      {(() => {
                        const left = daysUntil(ms.endDate);
                        if (ms.status === 'EXPIRED' || (ms.status === 'ACTIVE' && left < 0)) {
                          const ago = Math.abs(left);
                          return (
                            <span className="text-[11px] font-medium text-rose-400 block">
                              {ago > 0 ? `Expired ${ago} day${ago === 1 ? '' : 's'} ago` : 'Expired'}
                            </span>
                          );
                        }
                        if (ms.status === 'ACTIVE' && left >= 0 && left <= 3) {
                          return (
                            <span className="text-[11px] font-medium text-[#FB923C] block">
                              {left === 0
                                ? 'Expires today'
                                : left === 1
                                  ? 'Expires tomorrow'
                                  : `Expires in ${left} days`}
                            </span>
                          );
                        }
                        return null;
                      })()}
                      {ms.totalFrozenDays > 0 && (
                        <span className="text-[11px] text-sky-400">
                          Extended +{ms.totalFrozenDays} days
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge value={ms.status} />
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge value={ms.paymentStatus} />
                    </td>
                    {statusTab !== 'ACTIVE' && (
                      <td className="py-3.5 px-4 text-right">
                        {canSendMail && (
                          <button
                            type="button"
                            disabled={!member?.email}
                            onClick={() => member && openMailModal(ms, member)}
                            title={
                              member?.email
                                ? `Compose email to ${member.email}`
                                : 'Member has no email address on file'
                            }
                            aria-label={`Compose email to ${member?.fullName ?? 'member'}`}
                            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#272C37] bg-[#111317] hover:border-[#F97316] hover:text-[#FB923C] disabled:opacity-45 disabled:cursor-not-allowed text-[#D1D5DB] cursor-pointer transition-colors"
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Assign Modal */}
      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign Membership"
        subtitle="Creates a new membership record with optional initial partial/full payment."
      >
        <form onSubmit={handleAssign} className="space-y-3.5">
          {error && (
            <div className="p-2.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-xs text-rose-400">
              {error}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Member</label>
            <select
              value={assignForm.memberId}
              onChange={(e) => setAssignForm({ ...assignForm, memberId: e.target.value })}
              className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.memberCode})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Plan</label>
              <select
                value={assignForm.planId}
                onChange={(e) => setAssignForm({ ...assignForm, planId: e.target.value })}
                className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              >
                {plans
                  .filter((p) => p.isActive)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.tierLabel ? ` — ${p.tierLabel}` : ''} ({formatCurrency(p.price)})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Start Date</label>
              <input
                type="date"
                value={assignForm.startDate}
                onChange={(e) => setAssignForm({ ...assignForm, startDate: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
          </div>
          <PlanSummaryNote plan={selectedAssignPlan} />
          {hasPermission('payments.create') && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                  Initial Payment (INR, optional)
                </label>
                <input
                  type="number"
                  min={0}
                  placeholder="0 for Unpaid"
                  value={assignForm.initialMajor}
                  onChange={(e) => setAssignForm({ ...assignForm, initialMajor: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Method</label>
                <select
                  value={assignForm.method}
                  onChange={(e) =>
                    setAssignForm({ ...assignForm, method: e.target.value as PaymentMethod })
                  }
                  className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
                >
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
              </div>
            </div>
          )}
          <label className="flex items-start gap-2.5 rounded-lg bg-[#111317] border border-[#272C37] p-3 cursor-pointer hover:border-[#F97316]/50 transition-colors">
            <input
              type="checkbox"
              checked={Boolean(selectedAssignMember?.email) && assignForm.sendEmailWithBill}
              disabled={!selectedAssignMember?.email}
              onChange={(e) =>
                setAssignForm({ ...assignForm, sendEmailWithBill: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 rounded accent-[#F97316] cursor-pointer disabled:opacity-40"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F8FAFC]">
                <Mail className="w-3.5 h-3.5 text-[#F97316]" />
                <span>Send Enrollment Email with PDF Bill</span>
              </div>
              <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                {selectedAssignMember?.email
                  ? `Emails enrollment confirmation & attached PDF bill to ${selectedAssignMember.email}.`
                  : 'Selected member has no email address on file.'}
              </p>
            </div>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setAssignOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#272C37] text-xs font-semibold text-[#9CA3AF] hover:text-white cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-xs font-semibold cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {submitting ? 'Assigning...' : 'Assign Plan'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Compose Membership Reminder Email Modal */}
      <Modal
        open={Boolean(mailTarget)}
        onClose={() => !sendingMail && setMailTarget(null)}
        title="Send Membership Email"
        subtitle={
          mailTarget
            ? `${mailTarget.member.fullName} (${mailTarget.member.memberCode}) • ${mailTarget.ms.planName}`
            : ''
        }
      >
        {mailTarget && (
          <form onSubmit={handleSendMail} className="space-y-3.5">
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
                placeholder="Write membership expiry or renewal reminder details..."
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
