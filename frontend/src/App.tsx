import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { GymFlowProvider, useGymFlow } from './context/GymFlowContext';
import { DashboardLayout } from './layouts/DashboardLayout';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MembersPage } from './pages/MembersPage';
import { MembershipsPage } from './pages/MembershipsPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { PlansPage } from './pages/PlansPage';
import { RemindersPage } from './pages/RemindersPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StaffPage } from './pages/StaffPage';
import { StaffRegisterPage } from './pages/StaffRegisterPage';
import type { StaffPermission } from './types/gymflow';

const RequirePermission: React.FC<{
  permission: StaffPermission | StaffPermission[];
  ownerOnly?: boolean;
  children: React.ReactNode;
}> = ({ permission, ownerOnly = false, children }) => {
  const { isOwner, hasPermission, currentUser } = useGymFlow();
  const perms = Array.isArray(permission) ? permission : [permission];
  if (isOwner || (!ownerOnly && perms.some((p) => hasPermission(p)))) {
    return <>{children}</>;
  }
  return (
    <div className="rounded-xl bg-[#151820] border border-[#272C37] p-8 text-center space-y-2 max-w-lg mx-auto mt-8">
      <ShieldAlert className="w-8 h-8 text-[#F97316] mx-auto" />
      <h2 className="text-base font-bold text-[#F8FAFC]">Access Restricted</h2>
      <p className="text-xs text-[#9CA3AF]">
        {ownerOnly
          ? 'Financial reports and overall profit metrics are restricted exclusively to Gym Owners.'
          : (
            <>
              Your account ({currentUser?.staffId || currentUser?.email}) does not currently have{' '}
              <span className="font-mono text-[#FB923C]">{perms.join(' or ')}</span> permission. Contact your gym owner to request access.
            </>
          )}
      </p>
    </div>
  );
};

const AppRoutes: React.FC = () => {
  const { currentUser, authLoading } = useGymFlow();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0B0D11] text-[#F8FAFC] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-[#F97316] animate-spin" />
        <p className="text-xs font-medium text-[#9CA3AF]">Verifying GymFlow session...</p>
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={currentUser ? <Navigate to="/" replace /> : <LoginPage initialAction="login" />}
      />
      <Route
        path="/register"
        element={currentUser ? <Navigate to="/" replace /> : <LoginPage initialAction="register" />}
      />
      <Route
        path="/staff-register"
        element={currentUser ? <Navigate to="/" replace /> : <StaffRegisterPage />}
      />
      <Route
        path="/register-staff"
        element={currentUser ? <Navigate to="/" replace /> : <StaffRegisterPage />}
      />

      {currentUser ? (
        <Route element={<DashboardLayout />}>
          <Route
            path="/"
            element={
              <RequirePermission permission="dashboard.view">
                <DashboardPage />
              </RequirePermission>
            }
          />
          <Route
            path="/members"
            element={
              <RequirePermission permission="members.view">
                <MembersPage />
              </RequirePermission>
            }
          />
          <Route
            path="/plans"
            element={
              <RequirePermission permission="memberships.view">
                <PlansPage />
              </RequirePermission>
            }
          />
          <Route
            path="/memberships"
            element={
              <RequirePermission permission="memberships.view">
                <MembershipsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/payments"
            element={
              <RequirePermission permission={['payments.view', 'payments.create']}>
                <PaymentsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/reports"
            element={
              <RequirePermission permission="reports.view" ownerOnly>
                <ReportsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/reminders"
            element={
              <RequirePermission permission="settings.manage">
                <RemindersPage />
              </RequirePermission>
            }
          />
          <Route
            path="/staff"
            element={
              <RequirePermission permission={['staff.view', 'tasks.manage']}>
                <StaffPage />
              </RequirePermission>
            }
          />
          <Route
            path="/settings"
            element={
              <RequirePermission permission="settings.manage" ownerOnly>
                <SettingsPage />
              </RequirePermission>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      ) : (
        <Route path="*" element={<Navigate to="/login" replace />} />
      )}
    </Routes>
  );
};

export function App() {
  return (
    <GymFlowProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </GymFlowProvider>
  );
}

export default App;
