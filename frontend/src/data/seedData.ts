import type {
  GymProfile,
  Member,
  Membership,
  MembershipPlan,
  NotificationLog,
  PaymentEntry,
} from '../types/gymflow';

export const INITIAL_GYM: GymProfile = {
  id: '',
  name: 'GymFlow',
  phone: '',
  email: '',
  address: '',
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  reminderSettings: {
    welcomeEnabled: true,
    renewalEnabled: true,
    expiry7DayEnabled: true,
    expiry2DayEnabled: true,
    expiryDayEnabled: true,
    expiredEnabled: true,
    pendingFeeEnabled: true,
    pendingFeeIntervalDays: 7,
  },
};

export const INITIAL_PLANS: MembershipPlan[] = [
  {
    id: 'plan_monthly',
    gymId: '',
    name: 'Monthly Standard',
    planType: 'MONTHLY',
    tierLabel: 'Basic',
    durationValue: 1,
    durationUnit: 'MONTHS',
    price: 180000,
    description: 'Basic access plan covering strength floor, cardio zone, and standard trainer support.',
    benefits: [
      'Full gym weight floor access',
      'Basic cardio equipment access',
      'General floor trainer guidance',
      'Standard changing room access',
    ],
    coverImageUrl: '/images/plan-monthly.jpg',
    isActive: true,
  },
  {
    id: 'plan_quarterly',
    gymId: '',
    name: 'Quarterly Pro',
    planType: 'QUARTERLY',
    tierLabel: 'Pro',
    durationValue: 3,
    durationUnit: 'MONTHS',
    price: 450000,
    description: '3-month transformation plan adding day lockers, shower access, and workout routine setup.',
    benefits: [
      'Full strength & cardio floor access',
      'Day locker & shower facility access',
      'Initial workout routine & diet orientation',
      'Bi-weekly floor trainer progress check',
    ],
    coverImageUrl: '/images/plan-quarterly.jpg',
    isActive: true,
  },
  {
    id: 'plan_six_month',
    gymId: '',
    name: 'Half-Yearly Core',
    planType: 'SIX_MONTH',
    tierLabel: 'Core',
    durationValue: 6,
    durationUnit: 'MONTHS',
    price: 820000,
    description: '6-month unlimited training plan with dedicated locker, shower, group classes, and assessments.',
    benefits: [
      'Unlimited strength, cardio & functional zones',
      'Dedicated locker & hot shower facility',
      'Group conditioning & mobility classes',
      'Monthly body composition check & diet guidance',
    ],
    coverImageUrl: '/images/plan-sixmonth.jpg',
    isActive: true,
  },
  {
    id: 'plan_yearly',
    gymId: '',
    name: 'Annual Elite',
    planType: 'YEARLY',
    tierLabel: 'All-Inclusive Elite',
    durationValue: 12,
    durationUnit: 'MONTHS',
    price: 1440000,
    description: 'All-inclusive annual membership with every gym benefit: locker, shower, cardio, PT kickoff & freeze days.',
    benefits: [
      'All gym benefits included across every training zone',
      'Full cardio, strength & functional conditioning floor',
      'Personal locker, towel & hot shower access',
      'Monthly InBody scan & custom nutrition review',
      '1-on-1 trainer kickoff session + membership freeze flexibility',
    ],
    coverImageUrl: '/images/plan-yearly.jpg',
    isActive: true,
  },
];

export const INITIAL_MEMBERS: Member[] = [];

export const INITIAL_MEMBERSHIPS: Membership[] = [];

export const INITIAL_PAYMENTS: PaymentEntry[] = [];

export const INITIAL_NOTIFICATIONS: NotificationLog[] = [];
