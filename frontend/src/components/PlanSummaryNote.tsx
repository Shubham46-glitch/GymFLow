import React from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import type { MembershipPlan } from '../types/gymflow';
import { formatCurrency } from '../utils/format';

export const PlanSummaryNote: React.FC<{ plan?: MembershipPlan | null }> = ({ plan }) => {
  if (!plan) return null;

  return (
    <div className="rounded-lg bg-[#111317] border border-[#F97316]/35 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F8FAFC]">
          <Info className="w-3.5 h-3.5 text-[#F97316]" />
          <span>
            {plan.name}
            {plan.tierLabel ? ` (${plan.tierLabel})` : ''}
          </span>
        </div>
        <span className="text-xs font-bold text-[#FB923C] tabular-nums">
          {formatCurrency(plan.price)} • {plan.durationValue} {plan.durationUnit.toLowerCase()}
        </span>
      </div>
      {plan.description && (
        <p className="text-[11px] text-[#9CA3AF] leading-relaxed">{plan.description}</p>
      )}
      {plan.benefits && plan.benefits.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-0.5">
          {plan.benefits.map((benefit) => (
            <div key={benefit} className="inline-flex items-start gap-1.5 text-[11px] text-[#D1D5DB]">
              <CheckCircle2 className="w-3 h-3 text-[#F97316] shrink-0 mt-0.5" />
              <span>{benefit}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
