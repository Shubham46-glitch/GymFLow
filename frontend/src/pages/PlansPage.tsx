import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Crown,
  Dumbbell,
  Flame,
  Plus,
  UserPlus,
  Zap,
} from 'lucide-react';
import { useGymFlow } from '../context/GymFlowContext';
import { Modal } from '../components/Modal';
import { SmartImage } from '../components/SmartImage';
import { StatusBadge } from '../components/StatusBadge';
import type { DurationUnit, MembershipPlan, PlanType } from '../types/gymflow';
import { formatCurrency } from '../utils/format';

const PLAN_ICON: Record<PlanType, React.FC<{ className?: string }>> = {
  MONTHLY: Dumbbell,
  QUARTERLY: Flame,
  SIX_MONTH: Award,
  YEARLY: Crown,
  CUSTOM: Zap,
};

const PLAN_DEFAULT_IMAGE: Record<PlanType, string> = {
  MONTHLY: '/images/plan-monthly.jpg',
  QUARTERLY: '/images/plan-quarterly.jpg',
  SIX_MONTH: '/images/plan-sixmonth.jpg',
  YEARLY: '/images/plan-yearly.jpg',
  CUSTOM: '/images/plan-custom.jpg',
};

const PLAN_DEFAULT_TIER: Record<PlanType, string> = {
  MONTHLY: 'Basic',
  QUARTERLY: 'Pro',
  SIX_MONTH: 'Core',
  YEARLY: 'All-Inclusive Elite',
  CUSTOM: 'Custom',
};

export const PlansPage: React.FC = () => {
  const navigate = useNavigate();
  const { plans, hasPermission, addPlan, togglePlanActive } = useGymFlow();
  const [open, setOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<MembershipPlan | null>(null);
  const [form, setForm] = useState({
    name: '',
    planType: 'MONTHLY' as PlanType,
    tierLabel: 'Basic',
    durationValue: 1,
    durationUnit: 'MONTHS' as DurationUnit,
    priceMajor: '1800',
    description: '',
    benefitsText: '',
  });

  const handlePlanTypeChange = (planType: PlanType) => {
    const preset: Record<PlanType, { value: number; unit: DurationUnit }> = {
      MONTHLY: { value: 1, unit: 'MONTHS' },
      QUARTERLY: { value: 3, unit: 'MONTHS' },
      SIX_MONTH: { value: 6, unit: 'MONTHS' },
      YEARLY: { value: 12, unit: 'MONTHS' },
      CUSTOM: { value: 45, unit: 'DAYS' },
    };
    setForm((prev) => ({
      ...prev,
      planType,
      tierLabel: PLAN_DEFAULT_TIER[planType],
      durationValue: preset[planType].value,
      durationUnit: preset[planType].unit,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedBenefits = form.benefitsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    await addPlan({
      name: form.name,
      planType: form.planType,
      tierLabel: form.tierLabel || PLAN_DEFAULT_TIER[form.planType],
      durationValue: Number(form.durationValue),
      durationUnit: form.durationUnit,
      price: Math.round(Number(form.priceMajor) * 100),
      description: form.description || undefined,
      benefits: parsedBenefits.length > 0 ? parsedBenefits : undefined,
      coverImageUrl: PLAN_DEFAULT_IMAGE[form.planType],
    });
    setOpen(false);
    setForm({
      name: '',
      planType: 'MONTHLY',
      tierLabel: 'Basic',
      durationValue: 1,
      durationUnit: 'MONTHS',
      priceMajor: '1800',
      description: '',
      benefitsText: '',
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">Membership Plans</h1>
          <p className="text-sm text-[#9CA3AF]">
            Click any plan to view included facilities, locker/shower access, and benefits before enrolling a member.
          </p>
        </div>
        {hasPermission('memberships.create') && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] text-xs font-semibold cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            New Plan
          </button>
        )}
      </div>

      {/* Strictly 2 cards per row on medium+ screens */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {plans.map((plan) => {
          const Icon = PLAN_ICON[plan.planType] ?? Dumbbell;
          const tier = plan.tierLabel || PLAN_DEFAULT_TIER[plan.planType];
          return (
            <div
              key={plan.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedPlan(plan)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedPlan(plan);
                }
              }}
              className={`group rounded-2xl bg-[#151820] border border-[#272C37] hover:border-[#F97316]/60 overflow-hidden shadow-sm flex flex-col justify-between transition-all cursor-pointer text-left focus:outline-none focus:border-[#F97316] ${
                !plan.isActive ? 'opacity-65' : ''
              }`}
            >
              <div>
                {/* Visual Fitness Card Header */}
                <div className="relative h-36 w-full overflow-hidden bg-[#111317]">
                  <SmartImage
                    src={plan.coverImageUrl || PLAN_DEFAULT_IMAGE[plan.planType]}
                    alt={plan.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#151820] via-[#151820]/45 to-black/20" />
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#111317]/85 border border-white/10 text-[11px] font-semibold text-[#F8FAFC] backdrop-blur-sm">
                        <Calendar className="w-3 h-3 text-[#F97316]" />
                        {plan.durationValue} {plan.durationUnit.toLowerCase()}
                      </span>
                      <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-[#F97316]/20 border border-[#F97316]/40 text-[11px] font-semibold text-[#FB923C] backdrop-blur-sm">
                        {tier}
                      </span>
                    </div>
                    <StatusBadge value={plan.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </div>
                </div>

                {/* Card Body */}
                <div className="px-5 pb-4 -mt-3 relative z-10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-9 h-9 rounded-lg bg-[#1E232D] border border-[#2E3442] flex items-center justify-center text-[#F97316] shrink-0">
                        <Icon className="w-4 h-4" />
                      </span>
                      <h3 className="text-base font-bold text-[#F8FAFC] truncate">{plan.name}</h3>
                    </div>
                    <div className="text-xl font-bold text-[#F8FAFC] tabular-nums shrink-0">
                      {formatCurrency(plan.price)}
                    </div>
                  </div>

                  {plan.description && (
                    <p className="text-xs text-[#9CA3AF] leading-relaxed">{plan.description}</p>
                  )}

                  {plan.benefits && plan.benefits.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {plan.benefits.slice(0, 3).map((b) => (
                        <span
                          key={b}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#111317] border border-[#272C37] text-[11px] text-[#D1D5DB]"
                        >
                          <CheckCircle2 className="w-3 h-3 text-[#F97316] shrink-0" />
                          {b}
                        </span>
                      ))}
                      {plan.benefits.length > 3 && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#111317] border border-[#272C37] text-[11px] text-[#FB923C]">
                          +{plan.benefits.length - 3} more
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-5 py-3 border-t border-[#222631] bg-[#111317]/50 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#FB923C] group-hover:translate-x-0.5 transition-transform">
                  View What&apos;s Included <ArrowRight className="w-3.5 h-3.5" />
                </span>
                <div className="flex items-center gap-3">
                  {hasPermission('memberships.create') && plan.isActive && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(
                          hasPermission('members.create')
                            ? `/members?planId=${encodeURIComponent(plan.id)}`
                            : `/memberships?planId=${encodeURIComponent(plan.id)}`
                        );
                      }}
                      className="px-2.5 py-1 rounded-md bg-[#F97316] hover:bg-[#EA580C] text-[#111317] text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Enroll
                    </button>
                  )}
                  {hasPermission('memberships.edit') && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePlanActive(plan.id);
                      }}
                      className="text-xs font-semibold text-[#D1D5DB] hover:text-[#FB923C] cursor-pointer transition-colors"
                    >
                      {plan.isActive ? 'Archive Plan' : 'Activate Plan'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Plan Details & Included Benefits Modal */}
      <Modal
        open={Boolean(selectedPlan)}
        onClose={() => setSelectedPlan(null)}
        title={selectedPlan?.name ?? ''}
        subtitle={
          selectedPlan
            ? `${selectedPlan.tierLabel || PLAN_DEFAULT_TIER[selectedPlan.planType]} Tier • ${selectedPlan.durationValue} ${selectedPlan.durationUnit.toLowerCase()} • ${formatCurrency(selectedPlan.price)}`
            : ''
        }
      >
        {selectedPlan && (
          <div className="space-y-4">
            <div className="relative h-32 rounded-xl overflow-hidden bg-[#111317] border border-[#272C37]">
              <SmartImage
                src={selectedPlan.coverImageUrl || PLAN_DEFAULT_IMAGE[selectedPlan.planType]}
                alt={selectedPlan.name}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#151820] via-transparent to-black/30" />
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-md bg-[#F97316] text-[#111317] text-xs font-bold">
                  {selectedPlan.tierLabel || PLAN_DEFAULT_TIER[selectedPlan.planType]}
                </span>
                <span className="text-lg font-bold text-[#F8FAFC] tabular-nums bg-[#111317]/85 px-2.5 py-0.5 rounded-md border border-white/10">
                  {formatCurrency(selectedPlan.price)}
                </span>
              </div>
            </div>

            {selectedPlan.description && (
              <div className="rounded-lg bg-[#111317] border border-[#272C37] p-3 text-xs text-[#D1D5DB] leading-relaxed">
                <span className="font-semibold text-[#F8FAFC] block mb-1">Plan Overview</span>
                {selectedPlan.description}
              </div>
            )}

            <div className="rounded-lg bg-[#111317] border border-[#272C37] p-3.5 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                What This Plan Includes
              </div>
              {selectedPlan.benefits && selectedPlan.benefits.length > 0 ? (
                <ul className="space-y-2">
                  {selectedPlan.benefits.map((benefit) => (
                    <li
                      key={benefit}
                      className="flex items-start gap-2 text-xs text-[#F8FAFC]"
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
                      <span>{benefit}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#9CA3AF]">
                  Standard gym access for {selectedPlan.durationValue}{' '}
                  {selectedPlan.durationUnit.toLowerCase()}.
                </p>
              )}
            </div>

            {!hasPermission('memberships.create') && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-300">
                View-only mode: ask your Gym Owner to enable{' '}
                <span className="font-mono font-semibold">members.create</span> and{' '}
                <span className="font-mono font-semibold">memberships.create</span> in Staff &amp; Access to enroll walk-in members on this plan.
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              {hasPermission('members.create') && hasPermission('memberships.create') && selectedPlan.isActive && (
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedPlan.id;
                    setSelectedPlan(null);
                    navigate(`/members?planId=${encodeURIComponent(id)}`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#F97316]/40 bg-[#F97316]/12 hover:bg-[#F97316]/20 text-xs font-semibold text-[#FB923C] cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Add Walk-In Member with This Plan
                </button>
              )}
              {hasPermission('memberships.create') && selectedPlan.isActive && (
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedPlan.id;
                    setSelectedPlan(null);
                    navigate(`/memberships?planId=${encodeURIComponent(id)}`);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Assign to Member
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={open} onClose={() => setOpen(false)} title="Create Membership Plan">
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Plan Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Weekend Transformation"
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Tier Label</label>
              <input
                value={form.tierLabel}
                onChange={(e) => setForm({ ...form, tierLabel: e.target.value })}
                placeholder="e.g. Basic / Pro / Elite"
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Plan Type</label>
              <select
                value={form.planType}
                onChange={(e) => handlePlanTypeChange(e.target.value as PlanType)}
                className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              >
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="SIX_MONTH">Six Month</option>
                <option value="YEARLY">Yearly</option>
                <option value="CUSTOM">Custom</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Price (INR) *</label>
              <input
                type="number"
                required
                min={0}
                value={form.priceMajor}
                onChange={(e) => setForm({ ...form, priceMajor: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
            </div>
          </div>

          {form.planType === 'CUSTOM' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Duration</label>
                <input
                  type="number"
                  min={1}
                  value={form.durationValue}
                  onChange={(e) => setForm({ ...form, durationValue: Number(e.target.value) })}
                  className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Unit</label>
                <select
                  value={form.durationUnit}
                  onChange={(e) => setForm({ ...form, durationUnit: e.target.value as DurationUnit })}
                  className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
                >
                  <option value="DAYS">Days</option>
                  <option value="MONTHS">Months</option>
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Summary Note</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Brief overview of what this membership plan offers..."
              className="w-full p-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
              Included Benefits (one per line)
            </label>
            <textarea
              rows={3}
              value={form.benefitsText}
              onChange={(e) => setForm({ ...form, benefitsText: e.target.value })}
              placeholder={"Cardio & strength floor access\nLocker & shower access\nTrainer consultation"}
              className="w-full p-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#272C37] text-xs font-semibold text-[#9CA3AF] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] text-xs font-semibold cursor-pointer"
            >
              Save Plan
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
