export function formatCurrency(amountMinor: number, currency = 'INR'): string {
  const major = amountMinor / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: major % 1 === 0 ? 0 : 2,
  }).format(major);
}

export function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function daysUntil(isoDate: string): number {
  const target = new Date(isoDate);
  const today = new Date();
  target.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function addDuration(
  startDateIso: string,
  value: number,
  unit: 'DAYS' | 'MONTHS'
): string {
  const date = new Date(startDateIso + 'T00:00:00');
  if (unit === 'DAYS') {
    date.setDate(date.getDate() + Math.max(1, value) - 1);
  } else {
    const startDay = date.getDate();
    date.setMonth(date.getMonth() + value);
    // Clamp month-end overflows (e.g., Jan 31 + 1 month -> Feb 28)
    if (date.getDate() < startDay) {
      date.setDate(0);
    }
    date.setDate(date.getDate() - 1);
  }
  return date.toISOString().slice(0, 10);
}

export function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(dateIso + 'T00:00:00');
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function buildMonthlyRevenueSeries(
  payments: { paymentDate: string; direction: 'INFLOW' | 'OUTFLOW'; amount: number }[]
): { month: string; revenue: number }[] {
  const byMonth = new Map<string, number>();
  for (const p of payments) {
    const key = p.paymentDate.slice(0, 7);
    const delta = p.direction === 'INFLOW' ? p.amount : -p.amount;
    byMonth.set(key, (byMonth.get(key) ?? 0) + delta);
  }
  return Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([ym, minor]) => {
      const [year, month] = ym.split('-').map(Number);
      const label = new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit' }).format(
        new Date(year, (month || 1) - 1, 1)
      );
      return { month: label, revenue: Math.round(minor / 100) };
    });
}
