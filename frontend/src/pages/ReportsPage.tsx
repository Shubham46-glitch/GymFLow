import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useGymFlow } from '../context/GymFlowContext';
import { buildMonthlyRevenueSeries, formatCurrency } from '../utils/format';

export const ReportsPage: React.FC = () => {
  const { payments, memberships, isOwner } = useGymFlow();

  if (!isOwner) {
    return (
      <div className="rounded-xl bg-[#151820] border border-[#272C37] p-8 text-center text-sm text-[#9CA3AF]">
        Financial profit and revenue reports are restricted to Gym Owners.
      </div>
    );
  }

  const summary = useMemo(() => {
    const grossInflow = payments
      .filter((p) => p.direction === 'INFLOW')
      .reduce((sum, p) => sum + p.amount, 0);
    const outflows = payments
      .filter((p) => p.direction === 'OUTFLOW')
      .reduce((sum, p) => sum + p.amount, 0);
    const netRevenue = grossInflow - outflows;
    const pendingDues = memberships
      .filter((m) => m.status !== 'CANCELLED')
      .reduce((sum, m) => sum + m.remainingBalance, 0);

    const byMethod = (['UPI', 'CASH', 'CARD', 'BANK_TRANSFER'] as const).map((method) => {
      const total = payments
        .filter((p) => p.method === method)
        .reduce((sum, p) => (p.direction === 'INFLOW' ? sum + p.amount : sum - p.amount), 0);
      return { method: method.replace('_', ' '), amount: Math.round(total / 100) };
    });

    return { grossInflow, outflows, netRevenue, pendingDues, byMethod };
  }, [payments, memberships]);

  const trend = useMemo(() => buildMonthlyRevenueSeries(payments), [payments]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
          Revenue Reports &amp; Analytics
        </h1>
        <p className="text-sm text-[#9CA3AF]">
          Net collections (inflows minus reversals), payment method mix, and outstanding dues.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-4 shadow-sm">
          <div className="text-xs text-[#9CA3AF] font-medium">Gross Inflows</div>
          <div className="text-xl font-bold text-[#F8FAFC] mt-2 tabular-nums">
            {formatCurrency(summary.grossInflow)}
          </div>
        </div>
        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-4 shadow-sm">
          <div className="text-xs text-[#9CA3AF] font-medium">Reversals &amp; Outflows</div>
          <div className="text-xl font-bold text-rose-400 mt-2 tabular-nums">
            {formatCurrency(summary.outflows)}
          </div>
        </div>
        <div className="rounded-xl bg-[#151820] border border-[#F97316]/40 p-4 shadow-sm">
          <div className="text-xs text-[#9CA3AF] font-medium">Net Revenue</div>
          <div className="text-xl font-bold text-[#F97316] mt-2 tabular-nums">
            {formatCurrency(summary.netRevenue)}
          </div>
        </div>
        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-4 shadow-sm">
          <div className="text-xs text-[#9CA3AF] font-medium">Outstanding Dues</div>
          <div className="text-xl font-bold text-amber-400 mt-2 tabular-nums">
            {formatCurrency(summary.pendingDues)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-[#F8FAFC] mb-1">Monthly Net Revenue Trend</h2>
          <p className="text-xs text-[#9CA3AF] mb-4">Net collected revenue derived from ledger (INR)</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#252A36" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v) => [`₹${Number(v).toLocaleString('en-IN')}`, 'Net Revenue']}
                  contentStyle={{
                    backgroundColor: '#111317',
                    borderRadius: '10px',
                    borderColor: '#2A303D',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#F97316"
                  strokeWidth={2.5}
                  fill="#F97316"
                  fillOpacity={0.18}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-[#F8FAFC] mb-1">Net Revenue by Method</h2>
          <p className="text-xs text-[#9CA3AF] mb-4">Reconciled ledger breakdown (INR)</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.byMethod}>
                <CartesianGrid strokeDasharray="3 3" stroke="#252A36" vertical={false} />
                <XAxis dataKey="method" tick={{ fontSize: 12, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v) => [`₹${Number(v).toLocaleString('en-IN')}`, 'Net Amount']}
                  contentStyle={{
                    backgroundColor: '#111317',
                    borderRadius: '10px',
                    borderColor: '#2A303D',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="amount" fill="#F97316" radius={[6, 6, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
