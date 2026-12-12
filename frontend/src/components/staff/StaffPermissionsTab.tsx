import React, { useMemo, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Avatar } from '../Avatar';
import { StatusBadge } from '../StatusBadge';
import type { StaffPermission, StaffRecord } from '../../types/gymflow';
import { ALL_PERMISSIONS } from './staffPermissions';

interface StaffPermissionsTabProps {
  records: StaffRecord[];
  busyId: string | null;
  onTogglePermission: (rec: StaffRecord, perm: StaffPermission) => void;
}

export const StaffPermissionsTab: React.FC<StaffPermissionsTabProps> = ({
  records,
  busyId,
  onTogglePermission,
}) => {
  const [selectedId, setSelectedId] = useState<string>(records[0]?.id ?? 'ALL');

  const visibleRecords = useMemo(
    () =>
      selectedId === 'ALL'
        ? records
        : records.filter((r) => r.id === selectedId),
    [records, selectedId]
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#151820] border border-[#272C37] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[#F97316] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" /> Backend-Enforced RBAC Matrix
          </div>
          <p className="text-xs text-[#9CA3AF] mt-1">
            Owner-only controls (adding/removing staff, salaries, full financial reports, permissions &amp; activity logs) are strictly locked to Gym Owners on the API.
          </p>
        </div>
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="h-9 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs font-medium text-[#F8FAFC]"
        >
          <option value="ALL">All Staff Members ({records.length})</option>
          {records.map((r) => (
            <option key={r.id} value={r.id}>
              {r.fullName} ({r.staffId})
            </option>
          ))}
        </select>
      </div>

      {visibleRecords.length === 0 ? (
        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-8 text-center text-xs text-[#9CA3AF]">
          No staff members to configure yet. Invite staff from the Staff Directory tab.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleRecords.map((rec) => (
            <div
              key={rec.id}
              className="rounded-xl bg-[#151820] border border-[#272C37] p-5 shadow-sm space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222631] pb-3">
                <div className="flex items-center gap-3">
                  <Avatar name={rec.fullName} src={rec.profilePhotoUrl ?? undefined} size="md" accentRing />
                  <div>
                    <div className="font-semibold text-sm text-[#F8FAFC] flex items-center gap-2">
                      <span>{rec.fullName}</span>
                      <span className="font-mono text-xs text-[#FB923C]">{rec.staffId}</span>
                      <StatusBadge value={rec.isActive ? 'ACTIVE' : 'INACTIVE'} />
                    </div>
                    <div className="text-xs text-[#9CA3AF]">
                      {rec.designation} • {rec.permissions.length} permissions enabled
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {ALL_PERMISSIONS.map((perm) => {
                  const checked = rec.permissions.includes(perm.key);
                  const disabled = busyId === rec.id;
                  return (
                    <label
                      key={perm.key}
                      className={`flex items-start gap-2.5 p-3 rounded-lg border text-xs transition-colors ${
                        disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                      } ${
                        checked
                          ? 'border-[#F97316]/50 bg-[#F97316]/10 text-[#F8FAFC]'
                          : 'border-[#272C37] bg-[#111317] text-[#9CA3AF]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={checked}
                        onChange={() => onTogglePermission(rec, perm.key)}
                        className="accent-[#F97316] mt-0.5"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                          <span>{perm.label}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1B1F28] text-[#9CA3AF]">
                            {perm.group}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#6B7280] mt-0.5">{perm.description}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
