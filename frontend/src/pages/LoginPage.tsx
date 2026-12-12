import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  ChevronDown,
  Dumbbell,
  Loader2,
  Lock,
  Mail,
  User,
  UserCheck,
} from 'lucide-react';
import { AuthShowcase } from '../components/AuthShowcase';
import { useGymFlow } from '../context/GymFlowContext';
import type { UserRole } from '../types/gymflow';

type AuthAction = 'login' | 'register';

interface LoginPageProps {
  initialAction?: AuthAction;
}

export const LoginPage: React.FC<LoginPageProps> = ({ initialAction = 'login' }) => {
  const { login, registerOwner } = useGymFlow();
  const [action, setAction] = useState<AuthAction>(initialAction);
  const [loginRole, setLoginRole] = useState<UserRole | ''>('');
  const [gymName, setGymName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldsUnlocked, setFieldsUnlocked] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const switchAction = (next: AuthAction) => {
    if (submitting) return;
    setAction(next);
    if (next === 'login') {
      setLoginRole('');
    }
    setEmail('');
    setPassword('');
    setFieldsUnlocked(false);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (action === 'login' && !loginRole) {
      setError('Please select a role (Gym Owner or Authorized Staff) first.');
      return;
    }

    if (action === 'register') {
      if (gymName.trim().length < 2) {
        setError('Gym name must be at least 2 characters.');
        return;
      }
      if (ownerName.trim().length < 2) {
        setError('Owner name must be at least 2 characters.');
        return;
      }
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        setError('Password must be at least 8 characters and include a letter and a number.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res =
        action === 'login'
          ? await login(email.trim(), password, loginRole as UserRole)
          : await registerOwner({
              gymName: gymName.trim(),
              ownerName: ownerName.trim(),
              email: email.trim(),
              password,
            });

      if (!res.ok) {
        setError(res.error ?? 'Authentication failed. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#0B0D11] text-[#F8FAFC] grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
      {/* Full-bleed left-framed GymFlow push-up athlete studio background (keeps face visible left of card) */}
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute inset-y-0 left-0 w-full lg:w-[66%] overflow-hidden">
          <img
            src="/images/auth-pushup-loop.webp"
            alt=""
            className="w-full h-full object-cover object-[92%_55%] opacity-85"
          />
          <div className="hidden lg:block absolute inset-y-0 right-0 w-36 bg-gradient-to-l from-[#0B0D11] via-[#0B0D11]/75 to-transparent" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B0D11]/85 via-[#0B0D11]/25 to-[#0B0D11]/95" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D11]/80 via-transparent to-[#0B0D11]/55" />
      </div>

      <AuthShowcase />

      {/* Right: Translucent Charcoal Glass Login & Owner Registration Panel */}
      <div className="relative z-10 lg:col-span-5 flex items-center justify-center p-6 sm:p-8">
        <div className="w-full max-w-md rounded-2xl bg-[#151820]/82 backdrop-blur-md border border-[#2E3442] shadow-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#F97316] flex items-center justify-center text-[#111317] shrink-0">
              <Dumbbell className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#F8FAFC]">
                {action === 'login' ? 'Sign in to GymFlow' : 'Register Your Gym'}
              </h1>
              {action === 'register' && (
                <p className="text-xs text-[#9CA3AF]">Create a Gym Workspace &amp; Owner Account</p>
              )}
            </div>
          </div>

          {/* Sign In vs Register Owner Toggle */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#111317] border border-[#272C37]">
            <button
              type="button"
              disabled={submitting}
              onClick={() => switchAction('login')}
              className={`h-9 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                action === 'login'
                  ? 'bg-[#F97316] text-[#111317]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => switchAction('register')}
              className={`h-9 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                action === 'register'
                  ? 'bg-[#F97316] text-[#111317]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              Register Owner
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg bg-rose-500/12 border border-rose-500/30 px-3 py-2.5 text-xs font-medium text-rose-400"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-3.5">
            {action === 'login' ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#D1D5DB]">Sign In As *</label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-[#F97316] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    required
                    disabled={submitting}
                    value={loginRole}
                    onChange={(e) => {
                      setLoginRole(e.target.value as UserRole | '');
                      setEmail('');
                      setPassword('');
                      setFieldsUnlocked(false);
                      setError('');
                    }}
                    className={`w-full h-11 pl-9 pr-9 rounded-lg bg-[#111317] border border-[#272C37] text-sm font-medium focus:outline-none focus:border-[#F97316] appearance-none cursor-pointer disabled:opacity-60 ${
                      loginRole ? 'text-[#F8FAFC]' : 'text-[#6B7280]'
                    }`}
                  >
                    <option value="">Select role...</option>
                    <option value="OWNER" className="text-[#F8FAFC]">
                      Gym Owner
                    </option>
                    <option value="STAFF" className="text-[#F8FAFC]">
                      Authorized Staff
                    </option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#9CA3AF] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#D1D5DB]">Gym Name *</label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      disabled={submitting}
                      value={gymName}
                      onChange={(e) => setGymName(e.target.value)}
                      className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316] disabled:opacity-60"
                      placeholder="e.g. IronCore Fitness"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#D1D5DB]">
                    Owner Full Name *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      disabled={submitting}
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316] disabled:opacity-60"
                      placeholder="e.g. Rahul Sharma"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#D1D5DB]">Work Email *</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  key={`email-${action}-${loginRole || 'none'}`}
                  name={`gymflow_${action}_${loginRole || 'none'}_email`}
                  type="email"
                  required
                  readOnly={!fieldsUnlocked}
                  onFocus={() => setFieldsUnlocked(true)}
                  onPointerDown={() => setFieldsUnlocked(true)}
                  autoComplete="off"
                  disabled={submitting}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316] disabled:opacity-60"
                  placeholder={
                    action === 'login' && loginRole === 'STAFF'
                      ? 'staff@yourgym.com'
                      : 'name@yourgym.com'
                  }
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#D1D5DB]">Password *</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  key={`password-${action}-${loginRole || 'none'}`}
                  name={`gymflow_${action}_${loginRole || 'none'}_password`}
                  type="password"
                  required
                  readOnly={!fieldsUnlocked}
                  onFocus={() => setFieldsUnlocked(true)}
                  onPointerDown={() => setFieldsUnlocked(true)}
                  autoComplete="new-password"
                  disabled={submitting}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316] disabled:opacity-60"
                  placeholder={action === 'register' ? 'Min 8 chars (letter + number)' : 'Enter password'}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-sm font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting
                ? action === 'login'
                  ? 'Signing in...'
                  : 'Creating gym workspace...'
                : action === 'login'
                  ? loginRole === 'OWNER'
                    ? 'Sign In as Owner'
                    : loginRole === 'STAFF'
                      ? 'Sign In as Staff'
                      : 'Sign In'
                  : 'Create Gym & Owner Account'}
            </button>
          </form>

          {/* Link to Dedicated Staff Invitation Registration Page (Sign In view only) */}
          {action === 'login' && (
            <div className="border-t border-[#272C37] pt-4 flex items-center justify-between gap-2 text-xs">
              <span className="text-[#9CA3AF]">Invited as gym staff?</span>
              <Link
                to="/staff-register"
                className="inline-flex items-center gap-1 font-semibold text-[#FB923C] hover:text-[#F97316] transition-colors"
              >
                Activate Staff ID <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
