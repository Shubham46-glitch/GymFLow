import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Camera,
  Download,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  User,
} from 'lucide-react';
import { useGymFlow } from '../context/GymFlowContext';
import { Avatar } from '../components/Avatar';
import { Modal } from '../components/Modal';
import { PlanSummaryNote } from '../components/PlanSummaryNote';
import { StatusBadge } from '../components/StatusBadge';
import { downloadPaymentReceiptPdfApi, getMemberPaymentHistoryApi } from '../services/gymOpsApi';
import type { Member, MemberPaymentSummary, PaymentMethod } from '../types/gymflow';
import { addDaysIso, formatCurrency, formatDate } from '../utils/format';
import { readProfilePhotoFile } from '../utils/imageUpload';

export const MembersPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    members,
    plans,
    memberships,
    hasPermission,
    addMember,
    updateMemberStatus,
    updateMemberPhoto,
  } = useGymFlow();

  const activePlans = useMemo(() => plans.filter((p) => p.isActive), [plans]);
  const canEnrollPlan = hasPermission('memberships.create');

  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [paymentSummary, setPaymentSummary] = useState<MemberPaymentSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    age: '',
    address: '',
    emergencyName: '',
    emergencyPhone: '',
    emergencyRelationship: '',
    joiningDate: todayIso,
    paymentDueDate: addDaysIso(todayIso, 7),
    profilePhotoUrl: '',
    notes: '',
    planId: activePlans[0]?.id ?? '',
    initialMajor: '',
    paymentMethod: 'UPI' as PaymentMethod,
    sendEmailWithBill: true,
  });

  useEffect(() => {
    if (!form.planId && activePlans.length > 0) {
      setForm((prev) => ({ ...prev, planId: activePlans[0].id }));
    }
  }, [activePlans, form.planId]);

  useEffect(() => {
    const requestedPlanId = searchParams.get('planId');
    if (requestedPlanId && activePlans.some((p) => p.id === requestedPlanId)) {
      setForm((prev) => ({ ...prev, planId: requestedPlanId }));
      setAddOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, activePlans, setSearchParams]);

  useEffect(() => {
    let active = true;
    if (!selectedMemberId) {
      setPaymentSummary(null);
      setSummaryLoading(false);
      return;
    }
    setPaymentSummary(null);
    setSummaryLoading(true);
    getMemberPaymentHistoryApi(selectedMemberId).then((res) => {
      if (!active) return;
      setPaymentSummary(res.ok && res.data ? res.data : null);
      setSummaryLoading(false);
    });
    return () => {
      active = false;
    };
  }, [selectedMemberId]);

  const selectedFormPlan = useMemo(
    () => activePlans.find((p) => p.id === form.planId) ?? null,
    [activePlans, form.planId]
  );

  const selectedMember: Member | null = useMemo(
    () => members.find((m) => m.id === selectedMemberId) ?? null,
    [members, selectedMemberId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        (m.email?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [members, search]);

  const getLatestMembership = (memberId: string) =>
    memberships.find((ms) => ms.memberId === memberId);

  const getMemberDues = (memberId: string) =>
    memberships
      .filter((ms) => ms.memberId === memberId && ms.status !== 'CANCELLED')
      .reduce((sum, ms) => sum + ms.remainingBalance, 0);

  const handlePhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onSuccess: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await readProfilePhotoFile(file);
    if (!res.ok) {
      setPhotoError(res.error);
      return;
    }
    setPhotoError('');
    onSuccess(res.dataUrl);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    const initialMinor = form.initialMajor ? Math.round(Number(form.initialMajor) * 100) : 0;
    if (canEnrollPlan && selectedFormPlan && hasPermission('payments.create')) {
      if (Number.isNaN(initialMinor) || initialMinor < 0 || initialMinor > selectedFormPlan.price) {
        setFormError('Initial payment must be between 0 and the selected plan price.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await addMember({
        fullName: form.fullName,
        phone: form.phone,
        email: form.email || undefined,
        age: form.age ? Number(form.age) : undefined,
        address: form.address || undefined,
        emergencyName: form.emergencyName || undefined,
        emergencyPhone: form.emergencyPhone || undefined,
        emergencyRelationship: form.emergencyRelationship || undefined,
        joiningDate: form.joiningDate,
        profilePhotoUrl: form.profilePhotoUrl || undefined,
        notes: form.notes || undefined,
        planId: canEnrollPlan && form.planId ? form.planId : undefined,
        paymentDueDate: canEnrollPlan && form.planId ? form.paymentDueDate : undefined,
        initialPaymentAmount:
          canEnrollPlan && form.planId && hasPermission('payments.create') ? initialMinor : 0,
        paymentMethod: form.paymentMethod,
        sendEmailWithBill:
          canEnrollPlan && form.planId ? Boolean(form.email.trim()) && form.sendEmailWithBill : false,
      });

      if (!res.ok || !res.member) {
        setFormError(res.error ?? 'Failed to create member.');
        return;
      }

      const enrolledPlanName = canEnrollPlan && selectedFormPlan ? selectedFormPlan.name : null;
      setBanner({
        type: 'ok',
        text: [
          `Added ${res.member.fullName} (${res.member.memberCode})${
            enrolledPlanName ? ` • Enrolled on ${enrolledPlanName}` : ''
          }.`,
          res.emailNotice,
        ]
          .filter(Boolean)
          .join(' '),
      });

      const resetToday = new Date().toISOString().slice(0, 10);
      setForm({
        fullName: '',
        phone: '',
        email: '',
        age: '',
        address: '',
        emergencyName: '',
        emergencyPhone: '',
        emergencyRelationship: '',
        joiningDate: resetToday,
        paymentDueDate: addDaysIso(resetToday, 7),
        profilePhotoUrl: '',
        notes: '',
        planId: activePlans[0]?.id ?? '',
        initialMajor: '',
        paymentMethod: 'UPI',
        sendEmailWithBill: true,
      });
      setPhotoError('');
      setFormError('');
      setAddOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">Members</h1>
          <p className="text-sm text-[#9CA3AF]">
            Directory of member profiles, uploaded photos, emergency contacts, and joining dates.
          </p>
        </div>
        {hasPermission('members.create') ? (
          <button
            type="button"
            onClick={() => {
              setPhotoError('');
              setAddOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] text-xs font-semibold transition-colors cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            Add Member
          </button>
        ) : (
          <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-300 self-start">
            Read-only access: Gym Owner must enable <span className="font-mono">members.create</span> in Staff &amp; Access to add walk-in members.
          </div>
        )}
      </div>

      {/* Filters */}
      {banner && (
        <div
          className={`rounded-lg px-4 py-2.5 text-xs font-medium border ${
            banner.type === 'ok'
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/12 border-rose-500/30 text-rose-400'
          }`}
        >
          {banner.text}
        </div>
      )}
      <div className="relative">
        <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, phone, email, or code..."
          className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#151820] border border-[#272C37] text-sm text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316]"
        />
      </div>

      {/* Table */}
      <div className="rounded-xl bg-[#151820] border border-[#272C37] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#222631] bg-[#111317]/80 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                <th className="py-3 px-4">Member</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Joined</th>
                <th className="py-3 px-4">Latest Plan</th>
                <th className="py-3 px-4 text-right">Pending Dues</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222631] text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-xs text-[#9CA3AF]">
                    No members yet. Add your first walk-in or registered member to get started.
                  </td>
                </tr>
              ) : (
                filtered.map((member) => {
                const latest = getLatestMembership(member.id);
                const dues = getMemberDues(member.id);
                return (
                  <tr
                    key={member.id}
                    onClick={() => {
                      setPhotoError('');
                      setPaymentSummary(null);
                      setSummaryLoading(true);
                      setSelectedMemberId(member.id);
                    }}
                    className="hover:bg-[#1B1F28] transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <Avatar
                          name={member.fullName}
                          src={member.profilePhotoUrl}
                          size="md"
                          accentRing
                        />
                        <div>
                          <div className="font-semibold text-[#F8FAFC] flex items-center gap-1.5 flex-wrap">
                            <span>{member.fullName}</span>
                            {member.isDemo && (
                              <StatusBadge value={member.demoTag || 'DEMO'} tone="slate" />
                            )}
                          </div>
                          <div className="text-xs text-[#6B7280] tabular-nums">
                            {member.memberCode}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-xs font-medium text-[#F8FAFC] tabular-nums">
                        {member.phone}
                      </div>
                      <div className="text-xs text-[#9CA3AF]">{member.email || 'No email'}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#9CA3AF] tabular-nums">
                      {formatDate(member.joiningDate)}
                    </td>
                    <td className="py-3.5 px-4">
                      {latest ? (
                        <span className="text-xs font-medium text-[#E5E7EB]">
                          {latest.planName}
                        </span>
                      ) : (
                        <span className="text-xs text-[#6B7280]">No plan</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold tabular-nums">
                      {dues > 0 ? (
                        <span className="text-amber-400">{formatCurrency(dues)}</span>
                      ) : (
                        <span className="text-emerald-400 text-xs font-medium">Settled</span>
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

      {/* Add Member Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add New Member"
        subtitle="Register walk-in member details and assign the membership plan they bought."
      >
        <form onSubmit={handleAddSubmit} className="space-y-3.5">
          {formError && (
            <div className="p-2.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-xs text-rose-400">
              {formError}
            </div>
          )}
          {/* Photo Upload Row */}
          <div className="flex items-center gap-4 p-3 rounded-lg bg-[#111317] border border-[#272C37]">
            <Avatar
              name={form.fullName || 'New Member'}
              src={form.profilePhotoUrl}
              size="xl"
              accentRing
            />
            <div className="space-y-1">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1E232D] hover:bg-[#272C37] border border-[#2E3442] text-xs font-semibold text-[#F8FAFC] cursor-pointer">
                <Camera className="w-3.5 h-3.5 text-[#F97316]" />
                Upload Profile Photo
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) =>
                    handlePhotoUpload(e, (url) => setForm((f) => ({ ...f, profilePhotoUrl: url })))
                  }
                />
              </label>
              <p className="text-[11px] text-[#9CA3AF]">JPEG, PNG, or WebP (max 5 MB)</p>
              {photoError && <p className="text-[11px] text-rose-400">{photoError}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Full Name *</label>
              <input
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
                placeholder="e.g. Aditya Kulkarni"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                Phone Number *
              </label>
              <input
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
                placeholder="+91 98XXXXXXXX"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                Email (for reminders)
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
                placeholder="member@example.com"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Age</label>
              <input
                type="number"
                min={10}
                max={100}
                value={form.age}
                onChange={(e) => setForm({ ...form, age: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                Joining Date *
              </label>
              <input
                type="date"
                required
                value={form.joiningDate}
                onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Address</label>
              <input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
            </div>
          </div>

          <div className="rounded-lg bg-[#111317] border border-[#272C37] p-3 space-y-2.5">
            <div className="text-xs font-semibold text-[#D1D5DB]">Emergency Contact</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                value={form.emergencyName}
                onChange={(e) => setForm({ ...form, emergencyName: e.target.value })}
                placeholder="Contact name"
                className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
              <input
                value={form.emergencyPhone}
                onChange={(e) => setForm({ ...form, emergencyPhone: e.target.value })}
                placeholder="Phone"
                className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
              <input
                value={form.emergencyRelationship}
                onChange={(e) => setForm({ ...form, emergencyRelationship: e.target.value })}
                placeholder="Relationship"
                className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
            </div>
          </div>

          {canEnrollPlan && (
            <div className="rounded-lg bg-[#151820] border border-[#272C37] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#F8FAFC]">
                  Membership Plan Chosen *
                </label>
                <span className="text-[11px] text-[#9CA3AF]">
                  Assigned immediately on save
                </span>
              </div>
              <select
                value={form.planId}
                onChange={(e) => setForm({ ...form, planId: e.target.value })}
                className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              >
                <option value="">Profile Only (Assign plan later)</option>
                {activePlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.tierLabel ? ` — ${p.tierLabel}` : ''} ({formatCurrency(p.price)})
                  </option>
                ))}
              </select>

              <PlanSummaryNote plan={selectedFormPlan} />

              {selectedFormPlan && (
                <div>
                  <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                    Payment Due Date (separate from membership expiry)
                  </label>
                  <input
                    type="date"
                    value={form.paymentDueDate}
                    onChange={(e) => setForm({ ...form, paymentDueDate: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
                  />
                </div>
              )}

              {selectedFormPlan && hasPermission('payments.create') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                      Initial Payment Received (INR)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={selectedFormPlan.price / 100}
                      placeholder={`Up to ${selectedFormPlan.price / 100}`}
                      value={form.initialMajor}
                      onChange={(e) => setForm({ ...form, initialMajor: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                      Payment Method
                    </label>
                    <select
                      value={form.paymentMethod}
                      onChange={(e) =>
                        setForm({ ...form, paymentMethod: e.target.value as PaymentMethod })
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

              {selectedFormPlan && (
                <label className="flex items-start gap-2.5 rounded-lg bg-[#111317] border border-[#272C37] p-3 cursor-pointer hover:border-[#F97316]/50 transition-colors">
                  <input
                    type="checkbox"
                    checked={Boolean(form.email.trim()) && form.sendEmailWithBill}
                    disabled={!form.email.trim()}
                    onChange={(e) => setForm({ ...form, sendEmailWithBill: e.target.checked })}
                    className="mt-0.5 h-4 w-4 rounded accent-[#F97316] cursor-pointer disabled:opacity-40"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F8FAFC]">
                      <Mail className="w-3.5 h-3.5 text-[#F97316]" />
                      <span>Send Enrollment Email with PDF Bill</span>
                    </div>
                    <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                      {form.email.trim()
                        ? `Automatically emails welcome confirmation and PDF bill to ${form.email.trim()}.`
                        : 'Enter member email above to attach & send the enrollment PDF bill.'}
                    </p>
                  </div>
                </label>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setAddOpen(false)}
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
              {submitting ? 'Enrolling Member...' : 'Create Member'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Member Detail Modal */}
      <Modal
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMemberId(null)}
        title={selectedMember?.fullName ?? ''}
        subtitle={`${selectedMember?.memberCode ?? ''} • Joined ${
          selectedMember ? formatDate(selectedMember.joiningDate) : ''
        }`}
        maxWidthClass="max-w-2xl"
      >
        {selectedMember && (
          <div className="space-y-4">
            {/* Profile Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#111317] border border-[#272C37] p-4">
              <div className="flex items-center gap-3.5">
                <Avatar
                  name={selectedMember.fullName}
                  src={selectedMember.profilePhotoUrl}
                  size="xl"
                  accentRing
                />
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-base font-bold text-[#F8FAFC]">
                      {selectedMember.fullName}
                    </span>
                    <StatusBadge value={selectedMember.status} />
                    {selectedMember.isDemo && (
                      <StatusBadge value={selectedMember.demoTag || 'DEMO'} tone="slate" />
                    )}
                  </div>
                  <div className="text-xs text-[#9CA3AF] tabular-nums">
                    Member ID: <span className="font-mono text-[#FB923C]">{selectedMember.memberCode}</span> • Joined{' '}
                    {formatDate(selectedMember.joiningDate)}
                  </div>
                </div>
              </div>

              {(hasPermission('members.edit') || hasPermission('members.delete')) && (
                <div className="flex flex-wrap items-center gap-2">
                  {hasPermission('members.edit') && (
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#272C37] bg-[#1B1F28] hover:bg-[#232834] text-xs font-semibold text-[#F8FAFC] cursor-pointer">
                      <Camera className="w-3.5 h-3.5 text-[#F97316]" />
                      Update Photo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          handlePhotoUpload(e, (url) => updateMemberPhoto(selectedMember.id, url))
                        }
                      />
                    </label>
                  )}
                  {hasPermission('members.delete') && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = selectedMember.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
                        updateMemberStatus(selectedMember.id, next);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-[#272C37] bg-[#151820] text-xs font-semibold text-[#D1D5DB] hover:text-white cursor-pointer"
                    >
                      {selectedMember.status === 'ACTIVE' ? 'Archive Member' : 'Reactivate Member'}
                    </button>
                  )}
                </div>
              )}
            </div>
            {photoError && <p className="text-xs text-rose-400">{photoError}</p>}

            {/* Complete Personal & Contact Details */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF] mb-2">
                Personal &amp; Contact Information
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border border-[#272C37] bg-[#111317] p-3.5 text-xs">
                <div className="space-y-0.5">
                  <div className="text-[11px] text-[#6B7280] flex items-center gap-1">
                    <Phone className="w-3 h-3 text-[#F97316]" /> Phone Number
                  </div>
                  <div className="font-medium text-[#F8FAFC] tabular-nums">{selectedMember.phone}</div>
                </div>

                <div className="space-y-0.5">
                  <div className="text-[11px] text-[#6B7280] flex items-center gap-1">
                    <Mail className="w-3 h-3 text-[#F97316]" /> Email Address
                  </div>
                  <div className="font-medium text-[#F8FAFC] break-all">
                    {selectedMember.email || 'Not provided'}
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="text-[11px] text-[#6B7280] flex items-center gap-1">
                    <User className="w-3 h-3 text-[#F97316]" /> Age / Date of Birth
                  </div>
                  <div className="font-medium text-[#F8FAFC] tabular-nums">
                    {selectedMember.age ? `${selectedMember.age} years` : 'Age not set'}
                    {selectedMember.dateOfBirth ? ` (${formatDate(selectedMember.dateOfBirth)})` : ''}
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="text-[11px] text-[#6B7280] flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-[#F97316]" /> Joining Date
                  </div>
                  <div className="font-medium text-[#F8FAFC] tabular-nums">
                    {formatDate(selectedMember.joiningDate)}
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="text-[11px] text-[#6B7280] flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#F97316]" /> Address
                  </div>
                  <div className="font-medium text-[#F8FAFC]">
                    {selectedMember.address || 'Not provided'}
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="text-[11px] text-[#6B7280] flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3 text-[#F97316]" /> Emergency Contact
                  </div>
                  <div className="font-medium text-[#F8FAFC]">
                    {selectedMember.emergencyContact
                      ? `${selectedMember.emergencyContact.name}${
                          selectedMember.emergencyContact.relationship
                            ? ` (${selectedMember.emergencyContact.relationship})`
                            : ''
                        } • ${selectedMember.emergencyContact.phone}`
                      : 'Not provided'}
                  </div>
                </div>

                {selectedMember.notes && (
                  <div className="sm:col-span-2 pt-2 border-t border-[#222631] space-y-0.5">
                    <div className="text-[11px] text-[#6B7280]">Notes</div>
                    <div className="text-[#D1D5DB]">{selectedMember.notes}</div>
                  </div>
                )}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF] mb-2">
                Membership History
              </h4>
              <div className="space-y-2">
                {memberships.filter((ms) => ms.memberId === selectedMember.id).length === 0 ? (
                  <div className="rounded-lg border border-[#272C37] bg-[#111317] p-3 text-xs text-[#9CA3AF]">
                    No memberships assigned yet.
                  </div>
                ) : (
                  memberships
                    .filter((ms) => ms.memberId === selectedMember.id)
                    .map((ms) => (
                      <div
                        key={ms.id}
                        className="rounded-lg border border-[#272C37] bg-[#111317] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-[#F8FAFC] flex items-center gap-2">
                            <User className="w-3.5 h-3.5 text-[#F97316]" />
                            {ms.planName}
                            <StatusBadge value={ms.status} />
                          </div>
                          <div className="text-[#9CA3AF] mt-0.5 tabular-nums">
                            {formatDate(ms.startDate)} → {formatDate(ms.endDate)}
                            {ms.paymentDueDate ? ` • Due: ${formatDate(ms.paymentDueDate)}` : ''}
                            {ms.totalFrozenDays > 0 && ` (+${ms.totalFrozenDays}d frozen)`}
                          </div>
                        </div>
                        <div className="text-right tabular-nums">
                          <StatusBadge value={ms.paymentStatus} />
                          <div className="text-[#9CA3AF] mt-1">
                            Paid {formatCurrency(ms.amountPaid)} / {formatCurrency(ms.totalFee)}
                            {ms.remainingBalance > 0
                              ? ` • Balance: ${formatCurrency(ms.remainingBalance)}`
                              : ''}
                          </div>
                        </div>
                      </div>
                    ))
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  Member Payment History
                </h4>
                {paymentSummary && <StatusBadge value={paymentSummary.paymentStatus} />}
              </div>

              {summaryLoading ? (
                <div className="rounded-lg border border-[#272C37] bg-[#111317] p-4 flex items-center gap-2 text-xs text-[#9CA3AF]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#F97316]" /> Loading payment history...
                </div>
              ) : paymentSummary ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-lg border border-[#272C37] bg-[#111317] p-3">
                      <div className="text-[11px] text-[#9CA3AF]">Total Membership Fee</div>
                      <div className="text-sm font-bold text-[#F8FAFC] mt-0.5 tabular-nums">
                        {formatCurrency(paymentSummary.totalMembershipFee)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#272C37] bg-[#111317] p-3">
                      <div className="text-[11px] text-[#9CA3AF]">Total Amount Paid</div>
                      <div className="text-sm font-bold text-emerald-400 mt-0.5 tabular-nums">
                        {formatCurrency(paymentSummary.totalAmountPaid)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#272C37] bg-[#111317] p-3">
                      <div className="text-[11px] text-[#9CA3AF]">Outstanding Balance</div>
                      <div className="text-sm font-bold text-amber-400 mt-0.5 tabular-nums">
                        {formatCurrency(paymentSummary.outstandingBalance)}
                      </div>
                    </div>
                  </div>

                  {paymentSummary.transactions.length === 0 ? (
                    <div className="rounded-lg border border-[#272C37] bg-[#111317] p-4 text-xs text-[#9CA3AF]">
                      No payment transactions recorded for this member yet.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {paymentSummary.transactions.map((p) => (
                        <div
                          key={p.id}
                          className={`rounded-lg border border-[#272C37] bg-[#111317] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                            p.isReversed ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2 font-semibold text-[#F8FAFC]">
                              <span className="font-mono text-[#FB923C]">{p.transactionId}</span>
                              <StatusBadge value={p.entryType} />
                              <StatusBadge value={p.method} />
                              {p.isReversed && <StatusBadge value="REVERSED" tone="gray" />}
                            </div>
                            <div className="text-[11px] text-[#9CA3AF]">
                              {formatDate(p.paymentDate)} • Recorded by {p.recordedByName}
                              {p.referenceId ? ` • Ref: ${p.referenceId}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`font-bold tabular-nums ${
                                p.direction === 'INFLOW' ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {p.direction === 'INFLOW' ? '+' : '-'}
                              {formatCurrency(p.amount)}
                            </span>
                            <button
                              type="button"
                              onClick={() => downloadPaymentReceiptPdfApi(p.id, p.receiptNumber)}
                              title="Download PDF Receipt"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#272C37] bg-[#151820] hover:border-[#F97316] text-[11px] font-semibold text-[#F8FAFC] cursor-pointer"
                            >
                              <Download className="w-3 h-3 text-[#F97316]" /> PDF
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-[#272C37] bg-[#111317] p-4 text-xs text-[#9CA3AF]">
                  Payment history unavailable.
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
