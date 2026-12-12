import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  BarChart3,
  BellRing,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Dumbbell,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useGymFlow } from '../context/GymFlowContext';
import { Avatar } from '../components/Avatar';
import type { StaffPermission } from '../types/gymflow';

interface NavItem {
  to: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  permission: StaffPermission;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
  { to: '/members', label: 'Members', icon: Users, permission: 'members.view' },
  { to: '/plans', label: 'Plans', icon: Layers, permission: 'memberships.view' },
  { to: '/memberships', label: 'Memberships', icon: CreditCard, permission: 'memberships.view' },
  { to: '/payments', label: 'Payment Management', icon: Wallet, permission: 'payments.view' },
  { to: '/reports', label: 'Reports', icon: BarChart3, permission: 'reports.view' },
  { to: '/reminders', label: 'Email Reminders', icon: BellRing, permission: 'settings.manage' },
  { to: '/staff', label: 'Staff & Access', icon: ShieldCheck, permission: 'staff.view' },
  { to: '/settings', label: 'Gym Settings', icon: Settings, permission: 'settings.manage' },
];

export const DashboardLayout: React.FC = () => {
  const { currentUser, gym, isOwner, hasPermission, logout } = useGymFlow();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter(
    (item) =>
      isOwner ||
      hasPermission(item.permission) ||
      (item.to === '/payments' && hasPermission('payments.create')) ||
      (item.to === '/staff' && hasPermission('tasks.manage'))
  ).filter((item) => (item.to !== '/reports' && item.to !== '/settings') || isOwner);

  const SidebarContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full bg-[#111317] text-[#E5E7EB] select-none border-r border-[#222631]">
      {/* Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#222631] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#F97316] flex items-center justify-center text-[#111317] shrink-0">
            <Dumbbell className="w-5 h-5" />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#F8FAFC] leading-none">
                GymFlow
              </div>
              <div className="text-[11px] text-[#9CA3AF] truncate mt-1">{gym.name}</div>
            </div>
          )}
        </div>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-[#1C2029] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-[#1C2029] transition-colors cursor-pointer"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-1">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => isMobile && setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-[#F97316] text-[#111317] font-semibold shadow-sm'
                    : 'text-[#9CA3AF] hover:bg-[#1B1F28] hover:text-[#F8FAFC]'
                } ${collapsed && !isMobile ? 'justify-center px-2' : ''}`
              }
              title={collapsed && !isMobile ? item.label : undefined}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* Footer Profile & Logout */}
      <div className="p-3 border-t border-[#222631] space-y-2 shrink-0">
        {currentUser && (
          <div
            className={`px-2.5 py-2 rounded-lg bg-[#161922] border border-[#252A36] flex items-center gap-2.5 ${
              collapsed && !isMobile ? 'justify-center px-1.5' : ''
            }`}
          >
            <Avatar
              name={currentUser.name}
              src={currentUser.profilePhotoUrl ?? undefined}
              size="sm"
              accentRing
            />
            {(!collapsed || isMobile) && (
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold text-[#F8FAFC] truncate">
                    {currentUser.name}
                  </span>
                </div>
                <div className="text-[11px] text-[#9CA3AF] truncate mt-0.5">
                  {currentUser.staffId ? `${currentUser.staffId} • ` : ''}
                  {currentUser.designation || currentUser.email}
                </div>
              </div>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={logout}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#9CA3AF] hover:text-white hover:bg-[#1B1F28] transition-colors cursor-pointer ${
            collapsed && !isMobile ? 'justify-center' : ''
          }`}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {(!collapsed || isMobile) && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#0B0D11] text-[#F8FAFC]">
      <aside
        className={`hidden md:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[74px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{SidebarContent(false)}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/75" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-[80vw] h-full z-10 shadow-2xl">
            {SidebarContent(true)}
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-[#111317]/95 backdrop-blur-md border-b border-[#222631] px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="md:hidden p-2 rounded-lg border border-[#272C37] bg-[#151820] text-[#9CA3AF] hover:text-white cursor-pointer shrink-0"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="relative flex-1 min-w-0 h-14 overflow-hidden flex items-center">
            <div className="animate-gym-marquee-ltr flex items-center justify-center">
              <div className="relative inline-flex items-center justify-center px-3 select-none">
                <span
                  aria-hidden="true"
                  className="gymflow-echo-outline-far absolute inset-0 flex items-center justify-center text-xl sm:text-2xl font-black italic uppercase tracking-wider -translate-y-2.5 z-0 pointer-events-none"
                >
                  {gym.name}
                </span>
                <span
                  aria-hidden="true"
                  className="gymflow-echo-outline absolute inset-0 flex items-center justify-center text-xl sm:text-2xl font-black italic uppercase tracking-wider -translate-y-1 z-10 pointer-events-none"
                >
                  {gym.name}
                </span>
                <span
                  aria-hidden="true"
                  className="gymflow-echo-outline-far absolute inset-0 flex items-center justify-center text-xl sm:text-2xl font-black italic uppercase tracking-wider translate-y-2.5 z-0 pointer-events-none"
                >
                  {gym.name}
                </span>
                <span
                  aria-hidden="true"
                  className="gymflow-echo-outline absolute inset-0 flex items-center justify-center text-xl sm:text-2xl font-black italic uppercase tracking-wider translate-y-1 z-10 pointer-events-none"
                >
                  {gym.name}
                </span>
                <h1 className="relative z-30 text-xl sm:text-2xl font-black italic uppercase tracking-wider text-[#F97316] drop-shadow-[0_2px_10px_rgba(249,115,22,0.35)]">
                  {gym.name}
                </h1>
              </div>
            </div>
          </div>

          {currentUser && (
            <div className="flex items-center shrink-0">
              <span className="text-xs sm:text-sm font-semibold text-[#F8FAFC]">
                {currentUser.name}
              </span>
            </div>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
