import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Download, Edit3, IndianRupee, Loader2, Wallet } from 'lucide-react';
import { Avatar } from '../Avatar';
import { Modal } from '../Modal';
import { StatusBadge } from '../StatusBadge';
import {
  downloadSalarySlipPdfApi,
  getStaffSalariesApi,
  recordStaffSalaryPaymentApi,
  setStaffSalaryConfigApi,
} from '../../services/staffApi';
import type {
  PaymentMethod,
  SalaryType,
  StaffMonthlySalarySummary,
  StaffSalaryOverview,
} from '../../types/gymflow';
import { formatCurrency, formatDate } from '../../utils/format';

interface StaffSalaryTabProps {
  onNotify: (type: 'ok' | 'err', text: string) => void;
  onRefreshSummary: () => void;
}

export const StaffSalaryTab: React.FC<StaffSalaryTabProps> = ({ onNotify, onRefreshSummary }) => {
  const [salaryMonth, setSalaryMonth] = useState(new Date().toISOString().slice(0, 7));
  const [overview, setOverview] = useState<StaffSalaryOverview | null>(null);
  const [loading, setLoading] = useState(true);

  const [cfgTarget, setCfgTarget] = useState<StaffMonthlySalarySummary | null>(null);
  const [cfgSaving, setCfgSaving] = useState(false);
  const [cfgError, setCfgError] = useState('');
  const [cfgForm, setCfgForm] = useState({
    salaryType: 'MONTHLY' as SalaryType,
    baseMajor: '0',
    hourlyMajor: '0',
    hoursWorked: '0',
    bonusMajor: '0',
    deductionMajor: '0',
    notes: '',
  });

  const [payTarget, setPayTarget] = useState<StaffMonthlySalarySummary | null>(null);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const [downloadingSlipId, setDownloadingSlipId] = useState<string | null>(null);
  const [payForm, setPayForm] = useState({
    amountMajor: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    method: 'BANK_TRANSFER' as PaymentMethod,
    referenceId: '',
    notes: '',
  });

  const loadSalaries = useCallback(async () => {
    setLoading(true);
    const res = await getStaffSalariesApi(salaryMonth);
    if (res.ok && res.data) {
      setOverview(res.data);
    } else {
      onNotify('err', res.error ?? 'Failed to load salary overview.');
    }
    setLoading(false);
  }, [salaryMonth, onNotify]);

  useEffect(() => {
    loadSalaries();
  }, [loadSalaries]);

  const openConfigModal = (row: StaffMonthlySalarySummary) => {
    setCfgTarget(row);
    setCfgError('');
    setCfgForm({
      salaryType: row.salaryType,
      baseMajor: String(row.baseSalary / 100),
      hourlyMajor: String(row.hourlyRate / 100),
      hoursWorked: row.hoursWorked || '0',
      bonusMajor: String(row.bonus / 100),
      deductionMajor: String(row.deduction / 100),
      notes: row.notes ?? '',
    });
  };

  const previewGrossMajor =
    cfgForm.salaryType === 'HOURLY'
      ? Number(cfgForm.hourlyMajor || 0) * Number(cfgForm.hoursWorked || 0)
      : Number(cfgForm.baseMajor || 0);
  const previewNetMajor = Math.max(
    0,
    previewGrossMajor + Number(cfgForm.bonusMajor || 0) - Number(cfgForm.deductionMajor || 0)
  );

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfgTarget || cfgSaving) return;
    setCfgError('');
    setCfgSaving(true);
    try {
      const res = await setStaffSalaryConfigApi(cfgTarget.staffRecordId, {
        salaryMonth,
        salaryType: cfgForm.salaryType,
        baseSalary: Math.round(Number(cfgForm.baseMajor || 0) * 100),
        hourlyRate: Math.round(Number(cfgForm.hourlyMajor || 0) * 100),
        hoursWorked: Number(cfgForm.hoursWorked || 0),
        bonus: Math.round(Number(cfgForm.bonusMajor || 0) * 100),
        deduction: Math.round(Number(cfgForm.deductionMajor || 0) * 100),
        notes: cfgForm.notes.trim() || undefined,
      });
      if (!res.ok) {
        setCfgError(res.error ?? 'Failed to save salary settings.');
        return;
      }
      setCfgTarget(null);
      onNotify('ok', `Updated ${salaryMonth} compensation for ${cfgTarget.fullName}.`);
      await loadSalaries();
      onRefreshSummary();
    } finally {
      setCfgSaving(false);
    }
  };

  const openPayModal = (row: StaffMonthlySalarySummary) => {
    setPayTarget(row);
    setPayError('');
    setPayForm({
      amountMajor: String(row.remainingPayable / 100),
      paymentDate: new Date().toISOString().slice(0, 10),
      method: 'BANK_TRANSFER',
      referenceId: '',
      notes: '',
    });
  };

  const handleRecordPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || paying) return;
    const minor = Math.round(Number(payForm.amountMajor || 0) * 100);
    if (minor <= 0 || minor > payTarget.remainingPayable) {
      setPayError(
        `Amount must be between ₹1 and remaining payable (${formatCurrency(payTarget.remainingPayable)}).`
      );
      return;
    }
    setPayError('');
    setPaying(true);
    try {
      const res = await recordStaffSalaryPaymentApi({
        staffRecordId: payTarget.staffRecordId,
        salaryMonth,
        amount: minor,
        paymentDate: payForm.paymentDate,
        method: payForm.method,
        referenceId: payForm.referenceId.trim() || undefined,
        notes: payForm.notes.trim() || undefined,
        idempotencyKey: `sal_${payTarget.staffRecordId}_${salaryMonth}_${Date.now()}`,
      });
      if (!res.ok || !res.data) {
        setPayError(res.error ?? 'Salary payout failed.');
        return;
      }
      setPayTarget(null);
      onNotify(
        'ok',
        `Recorded salary payout ${res.data.paymentId} (${formatCurrency(res.data.amount)}) for ${res.data.staffName}.`
      );
      await loadSalaries();
      onRefreshSummary();
    } finally {
      setPaying(false);
    }
  };

  const handleDownloadSlip = async (id: string, slipNo: string) => {
    setDownloadingSlipId(id);
    const ok = await downloadSalarySlipPdfApi(id, slipNo);
    setDownloadingSlipId(null);
    if (!ok) {
      onNotify('err', 'Failed to download PDF salary slip.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Month selector & Totals */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#F97316]" />
          <label className="text-xs font-semibold text-[#D1D5DB]">Salary Month:</label>
          <input
            type="month"
            value={salaryMonth}
            onChange={(e) => setSalaryMonth(e.target.value)}
            className="h-9 px-3 rounded-lg bg-[#151820] border border-[#272C37] text-xs font-semibold text-[#F8FAFC]"
          />
        </div>
        {overview && (
          <div className="flex flex-wrap gap-3 text-xs">
            <div className="px-3 py-1.5 rounded-lg bg-[#151820] border border-[#272C37]">
              Net Payable:{' '}
              <strong className="text-[#F8FAFC] tabular-nums">
                {formatCurrency(overview.totalNetPayable)}
              </strong>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-[#151820] border border-[#272C37]">
              Paid:{' '}
              <strong className="text-emerald-400 tabular-nums">
                {formatCurrency(overview.totalPaid)}
              </strong>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-[#151820] border border-[#272C37]">
              Remaining:{' '}
              <strong className="text-amber-400 tabular-nums">
                {formatCurrency(overview.totalRemaining)}
              </strong>
            </div>
          </div>
        )}
      </div>

      {/* Staff Salary Table */}
      <div className="rounded-xl bg-[#151820] border border-[#272C37] shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-[#222631] flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
          <Wallet className="w-4 h-4 text-[#F97316]" /> Monthly Compensation Ledger ({salaryMonth})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#222631] bg-[#111317]/80 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                <th className="py-3 px-4">Staff Member</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Base / Gross</th>
                <th className="py-3 px-4 text-right">Bonus / Ded.</th>
                <th className="py-3 px-4 text-right">Net Payable</th>
                <th className="py-3 px-4 text-right">Paid</th>
                <th className="py-3 px-4 text-right">Remaining</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222631] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-[#9CA3AF]">
                    <Loader2 className="w-4 h-4 animate-spin inline mr-2 text-[#F97316]" /> Loading salary ledger...
                  </td>
                </tr>
              ) : !overview || overview.summaries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-[#9CA3AF]">
                    No staff records yet.
                  </td>
                </tr>
              ) : (
                overview.summaries.map((row) => (
                  <tr key={row.staffRecordId} className="hover:bg-[#1B1F28] transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={row.fullName} src={row.profilePhotoUrl ?? undefined} size="sm" />
                        <div>
                          <div className="font-semibold text-[#F8FAFC]">{row.fullName}</div>
                          <div className="text-[11px] text-[#9CA3AF]">
                            {row.staffId} • {row.designation}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={row.salaryType} />
                      {row.salaryType === 'HOURLY' && (
                        <div className="text-[11px] text-[#9CA3AF] mt-0.5 tabular-nums">
                          {formatCurrency(row.hourlyRate)}/hr × {row.hoursWorked}h
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#D1D5DB]">
                      {formatCurrency(row.grossPay)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      <span className="text-emerald-400">+{formatCurrency(row.bonus)}</span>
                      <div className="text-[11px] text-rose-400">
                        -{formatCurrency(row.deduction)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums text-[#F8FAFC]">
                      {formatCurrency(row.netPayable)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-emerald-400">
                      {formatCurrency(row.alreadyPaid)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums text-amber-400">
                      {formatCurrency(row.remainingPayable)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={row.salaryStatus} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openConfigModal(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#272C37] bg-[#111317] hover:border-[#F97316] text-[#F8FAFC] font-semibold cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3 text-[#F97316]" /> Set Salary
                        </button>
                        {row.remainingPayable > 0 && (
                          <button
                            type="button"
                            onClick={() => openPayModal(row)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#F97316] hover:bg-[#EA580C] text-[#111317] font-semibold cursor-pointer"
                          >
                            <IndianRupee className="w-3 h-3" /> Pay
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Immutable Payout History & PDF Salary Slips */}
      <div className="rounded-xl bg-[#151820] border border-[#272C37] shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-[#222631] text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
          Salary Payout History ({overview?.payments.length ?? 0})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#222631] bg-[#111317]/80 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                <th className="py-3 px-4">Payment / Slip ID</th>
                <th className="py-3 px-4">Staff</th>
                <th className="py-3 px-4">Method / Ref</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4 text-right">Paid</th>
                <th className="py-3 px-4 text-right">Remaining</th>
                <th className="py-3 px-4 text-right">Salary Slip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222631] text-xs">
              {!overview || overview.payments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#9CA3AF]">
                    No salary payments recorded for {salaryMonth}.
                  </td>
                </tr>
              ) : (
                overview.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-[#1B1F28]">
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-[#FB923C]">{p.paymentId}</div>
                      <div className="font-mono text-[11px] text-[#6B7280]">{p.slipNumber}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#F8FAFC]">{p.staffName}</div>
                      <div className="text-[11px] text-[#9CA3AF]">{p.staffId}</div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={p.method} />
                      {p.referenceId && (
                        <div className="text-[11px] text-[#9CA3AF] mt-0.5">{p.referenceId}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 tabular-nums text-[#D1D5DB]">
                      {formatDate(p.paymentDate)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-emerald-400 tabular-nums">
                      {formatCurrency(p.amount)}
                    </td>
                    <td className="py-3 px-4 text-right text-amber-400 tabular-nums">
                      {formatCurrency(p.remainingAfter)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={downloadingSlipId === p.id}
                        onClick={() => handleDownloadSlip(p.id, p.slipNumber)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#272C37] bg-[#111317] hover:border-[#F97316] text-[#F8FAFC] font-semibold cursor-pointer"
                      >
                        {downloadingSlipId === p.id ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[#F97316]" />
                        ) : (
                          <Download className="w-3 h-3 text-[#F97316]" />
                        )}
                        PDF Slip
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Configure Salary / Bonus / Deduction Modal */}
      <Modal
        open={Boolean(cfgTarget)}
        onClose={() => !cfgSaving && setCfgTarget(null)}
        title={`Configure Salary — ${cfgTarget?.fullName ?? ''}`}
        subtitle={`Compensation settings for ${salaryMonth}`}
      >
        <form onSubmit={handleSaveConfig} className="space-y-3.5">
          {cfgError && (
            <div className="p-2.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-xs text-rose-400">
              {cfgError}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Salary Type *</label>
            <select
              value={cfgForm.salaryType}
              onChange={(e) => setCfgForm({ ...cfgForm, salaryType: e.target.value as SalaryType })}
              className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
            >
              <option value="MONTHLY">Monthly Fixed Salary</option>
              <option value="HOURLY">Hourly Rate × Hours Worked</option>
            </select>
          </div>

          {cfgForm.salaryType === 'MONTHLY' ? (
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                Base Monthly Salary (INR) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={cfgForm.baseMajor}
                onChange={(e) => setCfgForm({ ...cfgForm, baseMajor: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                  Hourly Rate (INR) *
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={cfgForm.hourlyMajor}
                  onChange={(e) => setCfgForm({ ...cfgForm, hourlyMajor: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                  Hours Worked ({salaryMonth})
                </label>
                <input
                  type="number"
                  min={0}
                  max={744}
                  step="0.5"
                  value={cfgForm.hoursWorked}
                  onChange={(e) => setCfgForm({ ...cfgForm, hoursWorked: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Bonus (INR)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={cfgForm.bonusMajor}
                onChange={(e) => setCfgForm({ ...cfgForm, bonusMajor: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                Deduction (INR)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={cfgForm.deductionMajor}
                onChange={(e) => setCfgForm({ ...cfgForm, deductionMajor: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
              />
            </div>
          </div>

          <div className="rounded-lg bg-[#111317] border border-[#272C37] p-3 flex items-center justify-between text-xs">
            <span className="text-[#9CA3AF]">Calculated Net Payable ({salaryMonth}):</span>
            <span className="text-base font-bold text-[#FB923C] tabular-nums">
              {formatCurrency(Math.round(previewNetMajor * 100))}
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Notes</label>
            <input
              value={cfgForm.notes}
              onChange={(e) => setCfgForm({ ...cfgForm, notes: e.target.value })}
              placeholder="e.g. Performance bonus or leave deduction"
              className="w-full h-9 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={cfgSaving}
              onClick={() => setCfgTarget(null)}
              className="px-4 py-2 rounded-lg border border-[#272C37] text-xs font-semibold text-[#9CA3AF] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={cfgSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-xs font-semibold cursor-pointer"
            >
              {cfgSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Compensation
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Salary Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => !paying && setPayTarget(null)}
        title={`Record Salary Payment — ${payTarget?.fullName ?? ''}`}
        subtitle={`Month: ${salaryMonth} • Immutable payout ledger`}
      >
        {payTarget && (
          <form onSubmit={handleRecordPay} className="space-y-3.5">
            {payError && (
              <div className="p-2.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-xs text-rose-400">
                {payError}
              </div>
            )}
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#111317] border border-[#272C37] p-3 text-xs">
              <div>
                <div className="text-[#9CA3AF]">Net Payable</div>
                <div className="font-bold text-[#F8FAFC] tabular-nums">
                  {formatCurrency(payTarget.netPayable)}
                </div>
              </div>
              <div>
                <div className="text-[#9CA3AF]">Already Paid</div>
                <div className="font-bold text-emerald-400 tabular-nums">
                  {formatCurrency(payTarget.alreadyPaid)}
                </div>
              </div>
              <div>
                <div className="text-[#9CA3AF]">Remaining</div>
                <div className="font-bold text-amber-400 tabular-nums">
                  {formatCurrency(payTarget.remainingPayable)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                  Amount to Pay (INR) *
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={payForm.amountMajor}
                  onChange={(e) => setPayForm({ ...payForm, amountMajor: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm font-semibold text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                  Payment Date *
                </label>
                <input
                  type="date"
                  required
                  value={payForm.paymentDate}
                  onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Method *</label>
                <select
                  value={payForm.method}
                  onChange={(e) =>
                    setPayForm({ ...payForm, method: e.target.value as PaymentMethod })
                  }
                  className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
                >
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                  Reference ID
                </label>
                <input
                  value={payForm.referenceId}
                  onChange={(e) => setPayForm({ ...payForm, referenceId: e.target.value })}
                  placeholder="UTR / NEFT / Voucher #"
                  className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Notes</label>
              <input
                value={payForm.notes}
                onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                placeholder="e.g. Partial mid-month advance or final payout"
                className="w-full h-9 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={paying}
                onClick={() => setPayTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#272C37] text-xs font-semibold text-[#9CA3AF] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={paying}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-xs font-semibold cursor-pointer"
              >
                {paying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Record Payout
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
