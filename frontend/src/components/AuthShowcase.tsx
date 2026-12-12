import React from 'react';

const MOTIVATION_UP = [
  {
    tag: '01 • Discipline',
    text: 'Discipline beats motivation when the alarm rings at 5:30 AM.',
  },
  {
    tag: '02 • Consistency',
    text: 'Small reps every day build unstoppable strength over time.',
  },
  {
    tag: '03 • Retention',
    text: 'Every renewal is a promise kept — keep members chasing their best.',
  },
  {
    tag: '04 • Leadership',
    text: 'Great gyms run on energy on the floor and precision behind the desk.',
  },
  {
    tag: '05 • Grit',
    text: 'The hardest lift is showing up. Everything after that is progress.',
  },
  {
    tag: '06 • Standard',
    text: 'Zero shortcuts. Clean ledgers, strong coaching, loyal members.',
  },
];

const MOTIVATION_DOWN = [
  { tag: 'MINDSET', text: 'Show up. Lift heavy. Lead well.' },
  { tag: 'FOCUS', text: 'Stronger every morning.' },
  { tag: 'COMMUNITY', text: 'Built together under the iron.' },
  { tag: 'EXECUTION', text: 'Precision beats guesswork.' },
  { tag: 'ENERGY', text: 'Where sweat turns into confidence.' },
  { tag: 'COMMITMENT', text: 'One more set. One more day.' },
];

export const AuthShowcase: React.FC = () => {
  return (
    <div className="relative z-10 hidden lg:flex lg:col-span-7 flex-col justify-between gap-8 p-8 xl:p-12 overflow-hidden">
      {/* Top Headline & Brand Pill matching reference editorial layout */}
      <div className="space-y-4 max-w-xl">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#111317]/75 border border-[#F97316]/35 backdrop-blur-sm">
          <span className="w-2 h-2 rounded-full bg-[#F97316]" />
          <span className="text-[11px] font-semibold tracking-widest uppercase text-[#F8FAFC]">
            GymFlow • Operations Console
          </span>
        </div>
        <h2 className="text-4xl xl:text-5xl font-black tracking-tight text-[#F8FAFC] leading-[1.08] drop-shadow-lg">
          Where Fitness Becomes{' '}
          <span className="text-[#F97316]">Your Lifestyle</span>
        </h2>
        <p className="text-sm text-[#D1D5DB]/90 max-w-md leading-relaxed">
          Precision member management, automated renewals, staff accountability, and clean payment ledgers built for modern gyms.
        </p>
      </div>

      {/* Tall Vertical Scrolling Motivation Streams tucked cleanly along the left side */}
      <div className="max-w-xs xl:max-w-sm flex-1 min-h-[360px] max-h-[560px] overflow-hidden gym-scroll-group [mask-image:linear-gradient(to_bottom,transparent,black_12%,black_88%,transparent)]">
        <div className="grid grid-cols-12 gap-5 h-full">
          <div className="col-span-7 overflow-hidden">
            <div className="animate-gym-scroll-up flex flex-col gap-6 pb-6">
              {[...MOTIVATION_UP, ...MOTIVATION_UP].map((item, idx) => (
                <div key={`up-${idx}`} className="pl-3.5 border-l-2 border-[#F97316]/70 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-[#F97316]">
                    {item.tag}
                  </div>
                  <p className="text-xs xl:text-sm font-medium text-[#E5E7EB] leading-relaxed">
                    “{item.text}”
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="col-span-5 overflow-hidden border-l border-white/10 pl-3.5">
            <div className="animate-gym-scroll-down flex flex-col gap-7 pb-7">
              {[...MOTIVATION_DOWN, ...MOTIVATION_DOWN].map((item, idx) => (
                <div key={`down-${idx}`} className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-[#9CA3AF]">
                    {item.tag}
                  </div>
                  <p className="text-xs font-semibold text-[#F8FAFC]/90 leading-snug">
                    {item.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
