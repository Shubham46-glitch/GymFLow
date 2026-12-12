import React from 'react';

type BadgeTone = 'green' | 'amber' | 'red' | 'slate' | 'orange' | 'gray';

const TONE_MAP: Record<BadgeTone, string> = {
  green: 'bg-emerald-500/12 text-emerald-400 border-emerald-500/30',
  amber: 'bg-amber-500/12 text-amber-400 border-amber-500/30',
  red: 'bg-rose-500/12 text-rose-400 border-rose-500/30',
  slate: 'bg-sky-500/12 text-sky-300 border-sky-500/25',
  orange: 'bg-[#F97316]/15 text-[#FB923C] border-[#F97316]/35',
  gray: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30',
};

const VALUE_TO_TONE: Record<string, BadgeTone> = {
  ACTIVE: 'green',
  PAID: 'green',
  SENT: 'green',
  PARTIAL: 'amber',
  PENDING: 'amber',
  PENDING_REGISTRATION: 'amber',
  FROZEN: 'slate',
  UPI: 'slate',
  BANK_TRANSFER: 'slate',
  CASH: 'green',
  CARD: 'orange',
  OTHER: 'gray',
  EXPIRED: 'red',
  OVERDUE: 'red',
  REVERSAL: 'red',
  FAILED: 'red',
  REVOKED: 'red',
  DEACTIVATED: 'red',
  REVERSED: 'gray',
  INACTIVE: 'gray',
  CANCELLED: 'gray',
  SKIPPED: 'gray',
  OWNER: 'orange',
  STAFF: 'slate',
  DEMO: 'slate',
  COMPLETED: 'green',
  IN_PROGRESS: 'slate',
  LOW: 'gray',
  MEDIUM: 'slate',
  HIGH: 'amber',
  URGENT: 'red',
  MONTHLY: 'slate',
  HOURLY: 'orange',
};

const LABEL_MAP: Record<string, string> = {
  PARTIAL: 'Partially Paid',
};

export const StatusBadge: React.FC<{ value: string; tone?: BadgeTone }> = ({ value, tone }) => {
  const resolved = tone ?? VALUE_TO_TONE[value] ?? 'gray';
  const label = LABEL_MAP[value] ?? value.replace(/_/g, ' ');
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase tracking-wide border ${TONE_MAP[resolved]}`}
    >
      {label}
    </span>
  );
};
