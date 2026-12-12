import React, { useCallback, useEffect, useState } from 'react';
import { History, Loader2, Search } from 'lucide-react';
import { StatusBadge } from '../StatusBadge';
import { listStaffActivityLogsApi } from '../../services/staffApi';
import type { StaffActivityLog, StaffRecord } from '../../types/gymflow';

const ACTION_FILTERS = [
  'ALL',
  'MEMBER_ADDED',
  'MEMBER_UPDATED',
  'PAYMENT_RECORDED',
  'PAYMENT_REVERSED',
  'MEMBERSHIP_ASSIGNED',
  'MEMBERSHIP_RENEWED',
  'EXPIRY_EMAIL_SENT',
  'FEE_EMAIL_SENT',
  'TASK_CREATED',
  'TASK_STATUS_CHANGED',
  'TASK_COMPLETED',
  'SALARY_PAYMENT_RECORDED',
  'PERMISSIONS_UPDATED',
];

export const StaffActivityTab: React.FC<{
  staffRecords: StaffRecord[];
  onNotify: (type: 'ok' | 'err', text: string) => void;
}> = ({ staffRecords, onNotify }) => {
  const [logs, setLogs] = useState<StaffActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [staffFilter, setStaffFilter] = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    const res = await listStaffActivityLogsApi({
      staffRecordId: staffFilter,
      actionType: actionFilter,
      search,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    });
    if (res.ok && res.data) {
      setLogs(res.data);
    } else {
      onNotify('err', res.error ?? 'Failed to load staff activity logs.');
    }
    setLoading(false);
  }, [staffFilter, actionFilter, search, startDate, endDate, onNotify]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff name, action, or description..."
            className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316]"
          />
        </div>

        <select
          value={staffFilter}
          onChange={(e) => setStaffFilter(e.target.value)}
          className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC]"
        >
          <option value="ALL">All Actors / Staff</option>
          {staffRecords.map((s) => (
            <option key={s.id} value={s.id}>
              {s.fullName} ({s.staffId})
            </option>
          ))}
        </select>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC]"
        >
          {ACTION_FILTERS.map((a) => (
            <option key={a} value={a}>
              {a === 'ALL' ? 'All Activity Types' : a.replace(/_/g, ' ')}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC]"
        />
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC]"
        />
      </div>

      <div className="rounded-xl bg-[#151820] border border-[#272C37] shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-[#222631] flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
          <span className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#F97316]" /> Immutable Staff Activity Audit Trail ({logs.length})
          </span>
          <span className="text-[11px] font-normal text-[#6B7280]">
            Auto-recorded • Read-only
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#222631] bg-[#111317]/80 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                <th className="py-3 px-4">Date &amp; Time (UTC)</th>
                <th className="py-3 px-4">Staff / Actor</th>
                <th className="py-3 px-4">Activity Type</th>
                <th className="py-3 px-4">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222631] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-[#9CA3AF]">
                    <Loader2 className="w-4 h-4 animate-spin inline mr-2 text-[#F97316]" /> Loading audit trail...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-[#9CA3AF]">
                    No matching activity logs recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#1B1F28]">
                    <td className="py-3 px-4 text-[#9CA3AF] tabular-nums whitespace-nowrap">
                      {log.createdAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                        <span>{log.actorName}</span>
                        <StatusBadge value={log.actorRole} />
                      </div>
                      {log.staffId && (
                        <div className="font-mono text-[11px] text-[#9CA3AF]">{log.staffId}</div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge
                        value={log.actionType}
                        tone={
                          log.actionType.includes('REVERSED')
                            ? 'red'
                            : log.actionType.includes('COMPLETED') || log.actionType.includes('PAYMENT')
                              ? 'green'
                              : log.actionType.includes('EMAIL')
                                ? 'slate'
                                : 'orange'
                        }
                      />
                    </td>
                    <td className="py-3 px-4 text-[#D1D5DB]">{log.description}</td>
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
