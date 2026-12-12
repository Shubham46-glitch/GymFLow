import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Calendar, Loader2 } from 'lucide-react';
import { Avatar } from '../Avatar';
import { StatusBadge } from '../StatusBadge';
import type { DateRangePreset } from '../../services/gymOpsApi';
import { getStaffPerformanceApi } from '../../services/staffApi';
import type { StaffPerformanceItem } from '../../types/gymflow';
import { formatCurrency } from '../../utils/format';

export const StaffPerformanceTab: React.FC<{
  onNotify: (type: 'ok' | 'err', text: string) => void;
}> = ({ onNotify }) => {
  const [rangePreset, setRangePreset] = useState<DateRangePreset>('ALL');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [rows, setRows] = useState<StaffPerformanceItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadPerf = useCallback(async () => {
    setLoading(true);
    const res = await getStaffPerformanceApi({
      rangePreset,
      startDate: rangePreset === 'CUSTOM' ? customStart || undefined : undefined,
      endDate: rangePreset === 'CUSTOM' ? customEnd || undefined : undefined,
    });
    if (res.ok && res.data) {
      setRows(res.data);
    } else {
      onNotify('err', res.error ?? 'Failed to load staff performance analytics.');
    }
    setLoading(false);
  }, [rangePreset, customStart, customEnd, onNotify]);

  useEffect(() => {
    loadPerf();
  }, [loadPerf]);

  return (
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
              onClick={() => setRangePreset(p.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                rangePreset === p.key
                  ? 'bg-[#F97316] text-[#111317]'
                  : 'text-[#9CA3AF] hover:text-white hover:bg-[#1E232D]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {rangePreset === 'CUSTOM' && (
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

      <div className="rounded-xl bg-[#151820] border border-[#272C37] shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-[#222631] flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
          <BarChart3 className="w-4 h-4 text-[#F97316]" /> Staff-Wise Operational Performance
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#222631] bg-[#111317]/80 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                <th className="py-3 px-4">Staff Member</th>
                <th className="py-3 px-4 text-right">Members Reg.</th>
                <th className="py-3 px-4 text-right">Payments Collected</th>
                <th className="py-3 px-4 text-right">Tasks Assigned</th>
                <th className="py-3 px-4 text-right">Completed</th>
                <th className="py-3 px-4 text-right">Pending</th>
                <th className="py-3 px-4 text-right">Overdue</th>
                <th className="py-3 px-4 text-right">Renewals</th>
                <th className="py-3 px-4 text-right">Expiry Emails</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222631] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-[#9CA3AF]">
                    <Loader2 className="w-4 h-4 animate-spin inline mr-2 text-[#F97316]" /> Calculating real-time metrics...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-[#9CA3AF]">
                    No staff records available.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.staffRecordId} className="hover:bg-[#1B1F28] transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={r.fullName} src={r.profilePhotoUrl ?? undefined} size="sm" />
                        <div>
                          <div className="font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                            <span>{r.fullName}</span>
                            <StatusBadge value={r.isActive ? 'ACTIVE' : 'INACTIVE'} />
                          </div>
                          <div className="text-[11px] text-[#9CA3AF]">
                            {r.staffId} • {r.designation}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-[#F8FAFC]">
                      {r.membersRegistered}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      <div className="font-bold text-emerald-400">
                        {formatCurrency(r.paymentsCollectedAmount)}
                      </div>
                      <div className="text-[11px] text-[#9CA3AF]">
                        {r.paymentsCollectedCount} txns
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#D1D5DB]">
                      {r.tasksAssigned}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-emerald-400">
                      {r.tasksCompleted}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-amber-400">
                      {r.tasksPending}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-rose-400">
                      {r.tasksOverdue}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-[#FB923C]">
                      {r.renewalsHandled}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-sky-300">
                      {r.expiryEmailsSent}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
