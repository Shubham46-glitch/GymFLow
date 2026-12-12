import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  Clock,
  CreditCard,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useGymFlow } from '../context/GymFlowContext';
import { SmartImage } from '../components/SmartImage';
import { StatusBadge } from '../components/StatusBadge';
import { buildMonthlyRevenueSeries, daysUntil, formatCurrency, formatDate } from '../utils/format';

const METHOD_COLORS: Record<string, string> = {
  UPI: '#F97316',
  CASH: '#E5E7EB',
  CARD: '#38BDF8',
  BANK_TRANSFER: '#9CA3AF',
};

export const DashboardPage: React.FC = () => {
  const { currentUser, members, memberships, payments, hasPermission, isOwner } = useGymFlow();

  const canViewFinance = isOwner;

  const stats = useMemo(() => {
    const activeMemberships = memberships.filter((m) => m.status === 'ACTIVE');
    const frozenCount = memberships.filter((m) => m.status === 'FROZEN').length;
    const expiredCount = memberships.filter((m) => m.status === 'EXPIRED').length;
    const expiring7d = activeMemberships.filter((m) => {
      const d = daysUntil(m.endDate);
      return d >= 0 && d <= 7;
    });
    const expiring2d = activeMemberships.filter((m) => {
      const d = daysUntil(m.endDate);
      return d >= 0 && d <= 2;
    });
    const pendingDuesList = memberships.filter(
      (m) => m.remainingBalance > 0 && m.status !== 'CANCELLED'
    );
    const totalPending = pendingDuesList.reduce((sum, m) => sum + m.remainingBalance, 0);

    const netRevenue = payments.reduce((sum, p) => {
      return p.direction === 'INFLOW' ? sum + p.amount : sum - p.amount;
    }, 0);

    return {
      activeCount: activeMemberships.length,
      frozenCount,
      expiredCount,
      expiring7d,
      expiring2dCount: expiring2d.length,
      pendingDuesList,
      totalPending,
      netRevenue,
    };
  }, [memberships, payments]);

  const methodBreakdown = useMemo(() => {
    const map: Record<string, number> = { UPI: 0, CASH: 0, CARD: 0, BANK_TRANSFER: 0 };
    payments.forEach((p) => {
      map[p.method] = (map[p.method] ?? 0) + (p.direction === 'INFLOW' ? p.amount : -p.amount);
    });
    return Object.entries(map)
      .filter(([, val]) => val > 0)
      .map(([name, value]) => ({ name: name.replace('_', ' '), key: name, value: value / 100 }));
  }, [payments]);

  const monthlyRevenueData = useMemo(
    () => buildMonthlyRevenueSeries(payments),
    [payments]
  );

  const getMemberName = (memberId: string) =>
    members.find((m) => m.id === memberId)?.fullName ?? 'Unknown';

  return (
    <div className="relative space-y-6 min-h-[calc(100vh-7rem)]">
      {/* Full-Viewport Dark Studio Athlete Background (Shared for Owner & Staff Dashboards) */}
      <div
        aria-hidden="true"
        className="fixed inset-x-0 bottom-0 top-16 md:left-64 pointer-events-none z-0 overflow-hidden bg-[#0B0D11]"
      >
        <SmartImage
          src="/images/dashboard-hero-athlete.jpg"
          alt="GymFlow athlete background"
          className="w-full h-full object-cover object-top opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B0D11]/35 via-transparent to-[#0B0D11]/75" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D11]/85 via-transparent to-[#0B0D11]/45" />
      </div>

      {/* Transparent Hero Welcome Strip showing full athlete framing cleanly */}
      <section className="relative z-10 rounded-2xl bg-[#111317]/40 backdrop-blur-xs border border-[#F97316]/30 p-6 sm:p-8 shadow-lg flex flex-col md:flex-row md:items-center md:justify-between gap-5">
        <div className="space-y-2 max-w-xl">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F97316]/15 border border-[#F97316]/40 text-[11px] font-semibold uppercase tracking-wider text-[#FB923C]">
            {isOwner ? 'Owner Operations Console' : 'Staff Operations Hub'}
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F8FAFC] drop-shadow">
            Welcome back, {currentUser?.name.split(' ')[0]}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {hasPermission('members.create') && (
            <Link
              to="/members"
              className="px-4 py-2.5 rounded-lg border border-white/15 bg-[#111317]/75 hover:bg-[#1B1F28] text-xs font-semibold text-[#F8FAFC] transition-colors"
            >
              Manage Members
            </Link>
          )}
          {hasPermission('payments.create') && (
            <Link
              to="/payments"
              className="px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-xs font-semibold text-[#111317] transition-colors shadow-sm"
            >
              + Record Payment
            </Link>
          )}
        </div>
      </section>

      {/* KPI Grid */}
      <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#151820]/78 p-5 border border-[#F97316]/40 shadow-sm hover:border-[#F97316]/70 transition-colors backdrop-blur-sm">
          <div className="flex items-center justify-between text-[#9CA3AF] text-xs font-medium">
            <span>{canViewFinance ? 'Net Revenue Collected' : 'Active Members'}</span>
            <span className="p-2 rounded-lg bg-[#F97316]/15 text-[#F97316]">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-[#F8FAFC] mt-3 tabular-nums">
            {canViewFinance ? formatCurrency(stats.netRevenue) : members.length}
          </div>
        </div>

        <div className="rounded-xl bg-[#151820]/78 p-5 border border-[#272C37] shadow-sm hover:border-[#373E4E] transition-colors backdrop-blur-sm">
          <div className="flex items-center justify-between text-[#9CA3AF] text-xs font-medium">
            <span>Active Memberships</span>
            <span className="p-2 rounded-lg bg-emerald-500/12 text-emerald-400">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-[#F8FAFC] mt-3 tabular-nums">
            {stats.activeCount}
          </div>
        </div>

        <div className="rounded-xl bg-[#151820]/78 p-5 border border-[#272C37] shadow-sm hover:border-[#373E4E] transition-colors backdrop-blur-sm">
          <div className="flex items-center justify-between text-[#9CA3AF] text-xs font-medium">
            <span>Expiring Within 7 Days</span>
            <span className="p-2 rounded-lg bg-[#F97316]/15 text-[#FB923C]">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-[#F8FAFC] mt-3 tabular-nums">
            {stats.expiring7d.length}
          </div>
        </div>

        {canViewFinance ? (
          <div className="rounded-xl bg-[#151820]/78 p-5 border border-[#272C37] shadow-sm hover:border-[#373E4E] transition-colors backdrop-blur-sm">
            <div className="flex items-center justify-between text-[#9CA3AF] text-xs font-medium">
              <span>Pending Dues</span>
              <span className="p-2 rounded-lg bg-amber-500/12 text-amber-400">
                <Wallet className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl font-bold text-[#F8FAFC] mt-3 tabular-nums">
              {formatCurrency(stats.totalPending)}
            </div>
          </div>
        ) : (
          <div className="rounded-xl bg-[#151820]/78 p-5 border border-[#272C37] shadow-sm backdrop-blur-sm">
            <div className="flex items-center justify-between text-[#9CA3AF] text-xs font-medium">
              <span>Total Members</span>
              <span className="p-2 rounded-lg bg-[#1F2430] text-[#9CA3AF]">
                <CreditCard className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl font-bold text-[#F8FAFC] mt-3 tabular-nums">
              {members.length}
            </div>
          </div>
        )}
      </div>

      {/* Charts Row */}
      {canViewFinance && (
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-xl bg-[#151820]/82 border border-[#272C37] p-5 shadow-sm backdrop-blur-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">Monthly Collection Trend</h2>
              <Link
                to="/reports"
                className="text-xs font-semibold text-[#FB923C] hover:underline inline-flex items-center gap-1"
              >
                Full Report <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyRevenueData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#252A36" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val) => [`₹${Number(val).toLocaleString('en-IN')}`, 'Net Revenue']}
                    contentStyle={{
                      backgroundColor: '#111317',
                      borderRadius: '10px',
                      borderColor: '#2A303D',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="revenue" fill="#F97316" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl bg-[#151820]/82 border border-[#272C37] p-5 shadow-sm flex flex-col backdrop-blur-sm">
            <h2 className="text-sm font-semibold text-[#F8FAFC] mb-3">Collections by Method</h2>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={methodBreakdown}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={72}
                    paddingAngle={3}
                    stroke="#151820"
                  >
                    {methodBreakdown.map((entry) => (
                      <Cell key={entry.key} fill={METHOD_COLORS[entry.key] ?? '#9CA3AF'} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => `₹${Number(val).toLocaleString('en-IN')}`}
                    contentStyle={{
                      backgroundColor: '#111317',
                      borderRadius: '10px',
                      borderColor: '#2A303D',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-auto space-y-1.5 pt-2 border-t border-[#222631]">
              {methodBreakdown.map((m) => (
                <div key={m.key} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-[#9CA3AF]">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: METHOD_COLORS[m.key] ?? '#9CA3AF' }}
                    />
                    {m.name}
                  </span>
                  <span className="font-semibold text-[#F8FAFC] tabular-nums">
                    ₹{m.value.toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Actionable Tables */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl bg-[#151820]/82 border border-[#272C37] shadow-sm overflow-hidden backdrop-blur-sm">
          <div className="px-5 py-4 border-b border-[#222631] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#F8FAFC]">Expiring Within 7 Days</h2>
              <p className="text-xs text-[#9CA3AF]">Prioritize renewals before expiry</p>
            </div>
            <Link to="/memberships" className="text-xs font-semibold text-[#FB923C] hover:underline">
              View All
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#222631] bg-[#111317]/60 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  <th className="py-2.5 px-4">Member</th>
                  <th className="py-2.5 px-4">Plan</th>
                  <th className="py-2.5 px-4">Expiry</th>
                  <th className="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222631] text-sm">
                {stats.expiring7d.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-xs text-[#9CA3AF]">
                      No active memberships expiring in the next 7 days.
                    </td>
                  </tr>
                ) : (
                  stats.expiring7d.map((ms) => {
                    const left = daysUntil(ms.endDate);
                    return (
                      <tr key={ms.id} className="hover:bg-[#1B1F28] transition-colors">
                        <td className="py-3 px-4 font-medium text-[#F8FAFC]">
                          {getMemberName(ms.memberId)}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#9CA3AF]">{ms.planName}</td>
                        <td className="py-3 px-4 text-xs tabular-nums">
                          <span className="font-medium text-[#F8FAFC]">{formatDate(ms.endDate)}</span>
                          <span className="block text-[11px] text-[#FB923C]">
                            {left === 0 ? 'Expires today' : `In ${left} day${left === 1 ? '' : 's'}`}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <StatusBadge value={ms.paymentStatus} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {canViewFinance && (
          <div className="rounded-xl bg-[#151820]/82 border border-[#272C37] shadow-sm overflow-hidden backdrop-blur-sm">
            <div className="px-5 py-4 border-b border-[#222631] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400" />
                <div>
                  <h2 className="text-sm font-semibold text-[#F8FAFC]">Outstanding Pending Dues</h2>
                  <p className="text-xs text-[#9CA3AF]">Balances tracked independently of status</p>
                </div>
              </div>
              <Link to="/payments" className="text-xs font-semibold text-[#FB923C] hover:underline">
                Collect Fees
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#222631] bg-[#111317]/60 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    <th className="py-2.5 px-4">Member</th>
                    <th className="py-2.5 px-4">Membership</th>
                    <th className="py-2.5 px-4 text-right">Remaining</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222631] text-sm">
                  {stats.pendingDuesList.map((ms) => (
                    <tr key={ms.id} className="hover:bg-[#1B1F28] transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#F8FAFC]">{getMemberName(ms.memberId)}</div>
                        <div className="text-[11px] text-[#9CA3AF]">{ms.planName}</div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge value={ms.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-amber-400 tabular-nums">
                        {formatCurrency(ms.remainingBalance)}
                        <span className="block text-[11px] font-normal text-[#9CA3AF]">
                          of {formatCurrency(ms.totalFee)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
