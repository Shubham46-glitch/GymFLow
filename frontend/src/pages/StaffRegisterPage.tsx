import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Dumbbell,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { AuthShowcase } from '../components/AuthShowcase';
import { useGymFlow } from '../context/GymFlowContext';

export const StaffRegisterPage: React.FC = () => {
  const { registerStaff } = useGymFlow();
  const [staffId, setStaffId] = useState('');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (staffId.trim().length < 4) {
      setError('Enter the Staff ID issued by your gym owner.');
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Enter the 6-digit email verification OTP.');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError('Password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerStaff({
        staffId: staffId.trim().toUpperCase(),
        email: email.trim().toLowerCase(),
        otp: otp.trim(),
        password,
        confirmPassword,
      });
      if (!res.ok) {
        setError(res.error ?? 'Staff activation failed. Please verify your invitation details.');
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

      <div className="relative z-10 lg:col-span-5 flex items-center justify-center p-6 sm:p-8">
        <div className="w-full max-w-md rounded-2xl bg-[#151820]/82 backdrop-blur-md border border-[#2E3442] shadow-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#F97316] flex items-center justify-center text-[#111317] shrink-0">
              <Dumbbell className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#F8FAFC]">Staff Registration</h1>
              <p className="text-xs text-[#9CA3AF]">
                Verify your owner-issued Staff ID &amp; Email OTP
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-[#111317] border border-[#272C37] p-3 flex items-start gap-2.5 text-xs text-[#9CA3AF]">
            <ShieldCheck className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
            <span>
              Your Staff ID is single-use for initial activation and binds exclusively to the gym
              that invited you.
            </span>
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#D1D5DB]">Staff ID *</label>
                <div className="relative">
                  <BadgeCheck className="w-4 h-4 text-[#F97316] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    disabled={submitting}
                    value={staffId}
                    onChange={(e) => setStaffId(e.target.value.toUpperCase())}
                    className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm uppercase tracking-wider text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316] disabled:opacity-60"
                    placeholder="STF-XXXXXX"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#D1D5DB]">
                  Email OTP (6 digits) *
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    disabled={submitting}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm tracking-widest tabular-nums text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316] disabled:opacity-60"
                    placeholder="000000"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#D1D5DB]">
                Registered Email *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  name="gymflow_staff_register_email"
                  required
                  autoComplete="off"
                  disabled={submitting}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316] disabled:opacity-60"
                  placeholder="staff@yourgym.com"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#D1D5DB]">New Password *</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  disabled={submitting}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316] disabled:opacity-60"
                  placeholder="Min 8 chars (letter + number)"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#D1D5DB]">
                Confirm Password *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  disabled={submitting}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316] disabled:opacity-60"
                  placeholder="Re-enter new password"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-sm font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'Verifying & Activating...' : 'Activate Staff Account'}
            </button>
          </form>

          <div className="border-t border-[#272C37] pt-4">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9CA3AF] hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
