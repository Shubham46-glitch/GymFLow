import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Loader2,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useGymFlow } from '../context/GymFlowContext';
import { StatusBadge } from '../components/StatusBadge';
import { formatDate } from '../utils/format';

interface OccasionPreset {
  id: string;
  label: string;
  occasionTitle: string;
  subject: string;
  message: string;
}

const OCCASION_PRESETS: OccasionPreset[] = [
  {
    id: 'festival',
    label: 'Festival Wishes',
    occasionTitle: 'Warm Festive Wishes!',
    subject: 'Happy Festive Season from Our Gym Family!',
    message:
      'Wishing you and your family joy, good health, and strength this festive season!\nStay consistent with your workouts and enjoy special holiday energy on the floor.',
  },
  {
    id: 'new_year',
    label: 'New Year Fitness',
    occasionTitle: 'Happy New Year — Strong Start Ahead!',
    subject: 'New Year Wishes & Fitness Kickoff',
    message:
      'Happy New Year! Thank you for training with us.\nVisit the front desk this week to review your next fitness milestone and goal plan.',
  },
  {
    id: 'anniversary',
    label: 'Gym Anniversary',
    occasionTitle: 'Gym Anniversary Celebration',
    subject: 'Thank You for Being Part of Our Anniversary!',
    message:
      'We are celebrating another strong year of fitness together!\nStop by the gym desk to celebrate with our trainers and community.',
  },
  {
    id: 'holiday_hours',
    label: 'Holiday Schedule Notice',
    occasionTitle: 'Holiday Gym Timing Update',
    subject: 'Updated Holiday Floor Timings Notice',
    message:
      'Please note our updated holiday floor schedule so you can plan your training sessions smoothly.\nMorning and evening slots remain open for strength & cardio workouts.',
  },
];

export const RemindersPage: React.FC = () => {
  const {
    notifications,
    members,
    hasPermission,
    sendOccasionEmail,
    retryNotification,
  } = useGymFlow();

  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<string>('ALL');

  // Occasion / Festival Email State
  const [presetId, setPresetId] = useState<string>(OCCASION_PRESETS[0].id);
  const [recipientScope, setRecipientScope] = useState<string>('ALL');
  const [recipientMenuOpen, setRecipientMenuOpen] = useState<boolean>(false);
  const [recipientSearch, setRecipientSearch] = useState<string>('');
  const recipientPickerRef = useRef<HTMLDivElement | null>(null);
  const [occasionTitle, setOccasionTitle] = useState<string>(OCCASION_PRESETS[0].occasionTitle);
  const [occasionSubject, setOccasionSubject] = useState<string>(OCCASION_PRESETS[0].subject);
  const [occasionMessage, setOccasionMessage] = useState<string>(OCCASION_PRESETS[0].message);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        recipientPickerRef.current &&
        !recipientPickerRef.current.contains(event.target as Node)
      ) {
        setRecipientMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const membersWithEmail = useMemo(
    () => members.filter((m) => Boolean(m.email && m.email.trim())),
    [members]
  );

  const filteredRecipientMembers = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return membersWithEmail;
    return membersWithEmail.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        (m.email ?? '').toLowerCase().includes(q) ||
        m.phone.includes(q)
    );
  }, [membersWithEmail, recipientSearch]);

  const selectedMember = useMemo(
    () =>
      recipientScope === 'ALL'
        ? null
        : membersWithEmail.find((m) => m.id === recipientScope) ?? null,
    [membersWithEmail, recipientScope]
  );

  const filteredLogs = useMemo(() => {
    if (historyFilter === 'ALL') return notifications;
    return notifications.filter((n) => n.notificationType === historyFilter);
  }, [notifications, historyFilter]);

  const handlePresetChange = (id: string) => {
    setPresetId(id);
    const preset = OCCASION_PRESETS.find((p) => p.id === id);
    if (preset) {
      setOccasionTitle(preset.occasionTitle);
      setOccasionSubject(preset.subject);
      setOccasionMessage(preset.message);
    }
  };

  const handleSendOccasion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingKey) return;
    setSendingKey('occasion');
    try {
      const res = await sendOccasionEmail({
        occasionTitle: occasionTitle.trim(),
        subject: occasionSubject.trim(),
        message: occasionMessage.trim(),
        memberIds: recipientScope === 'ALL' ? undefined : [recipientScope],
      });
      setFeedback({ ok: res.ok, text: res.message });
    } finally {
      setSendingKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
          Email Reminders &amp; Occasions
        </h1>
        <p className="text-sm text-[#9CA3AF]">
          Send festive or occasion wishes to members and view complete email delivery history.
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-lg px-4 py-2.5 text-xs font-medium border ${
            feedback.ok
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-400'
              : 'bg-amber-500/12 border-amber-500/30 text-amber-400'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Occasion & Festival Email Composer */}
      {hasPermission('settings.manage') && (
        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
              <Sparkles className="w-4 h-4 text-[#F97316]" />
              Occasion &amp; Festival Email
            </div>
            <div className="flex flex-wrap gap-1.5">
              {OCCASION_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handlePresetChange(p.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                    presetId === p.id
                      ? 'bg-[#F97316]/15 border-[#F97316]/50 text-[#FB923C]'
                      : 'bg-[#111317] border-[#272C37] text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {membersWithEmail.length === 0 ? (
            <p className="text-xs text-[#9CA3AF]">
              Add at least one member with a registered email address to send occasion or festival emails.
            </p>
          ) : (
            <form onSubmit={handleSendOccasion} className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div ref={recipientPickerRef} className="relative">
                  <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                    Recipients
                  </label>
                  <button
                    type="button"
                    onClick={() => setRecipientMenuOpen((prev) => !prev)}
                    className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] hover:border-[#3A4150] focus:outline-none focus:border-[#F97316] text-xs text-[#F8FAFC] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate flex items-center gap-2">
                      {recipientScope === 'ALL' ? (
                        <>
                          <Users className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                          <span>All Members with Email ({membersWithEmail.length})</span>
                        </>
                      ) : selectedMember ? (
                        <span className="truncate">
                          {selectedMember.fullName} ({selectedMember.email})
                        </span>
                      ) : (
                        'Select recipient...'
                      )}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#9CA3AF] shrink-0 transition-transform ${
                        recipientMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {recipientMenuOpen && (
                    <div className="absolute z-30 left-0 right-0 mt-1.5 rounded-xl bg-[#151820] border border-[#2D3340] shadow-2xl overflow-hidden">
                      <div className="p-2 border-b border-[#222631] bg-[#111317]">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            autoFocus
                            value={recipientSearch}
                            onChange={(e) => setRecipientSearch(e.target.value)}
                            placeholder="Search member by name, code, phone, or email..."
                            className="w-full h-8 pl-8 pr-7 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316]"
                          />
                          {recipientSearch && (
                            <button
                              type="button"
                              onClick={() => setRecipientSearch('')}
                              aria-label="Clear member search"
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-white cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="max-h-60 overflow-y-auto py-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRecipientScope('ALL');
                            setRecipientSearch('');
                            setRecipientMenuOpen(false);
                          }}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            recipientScope === 'ALL'
                              ? 'bg-[#F97316]/15 text-[#FB923C] font-semibold'
                              : 'text-[#F8FAFC] hover:bg-[#1E232D]'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <Users className="w-3.5 h-3.5 shrink-0" />
                            All Members with Email ({membersWithEmail.length})
                          </span>
                          {recipientScope === 'ALL' && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>

                        <div className="my-1 border-t border-[#222631]" />

                        {!recipientSearch.trim() ? (
                          <div className="px-3 py-3 text-center text-[11px] text-[#9CA3AF]">
                            Type in the search box above to find a specific member
                          </div>
                        ) : filteredRecipientMembers.length === 0 ? (
                          <div className="px-3 py-4 text-center text-xs text-[#9CA3AF]">
                            No members matching &ldquo;{recipientSearch}&rdquo;
                          </div>
                        ) : (
                          filteredRecipientMembers.map((m) => {
                            const selected = recipientScope === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  setRecipientScope(m.id);
                                  setRecipientSearch('');
                                  setRecipientMenuOpen(false);
                                }}
                                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                  selected
                                    ? 'bg-[#F97316]/15 text-[#FB923C]'
                                    : 'text-[#F8FAFC] hover:bg-[#1E232D]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="font-medium flex items-center gap-1.5 truncate">
                                    <span className="truncate">{m.fullName}</span>
                                    {m.isDemo && (
                                      <StatusBadge value={m.demoTag || 'DEMO'} tone="slate" />
                                    )}
                                  </div>
                                  <div className="text-[11px] text-[#9CA3AF] truncate">
                                    {m.memberCode} • {m.email}
                                  </div>
                                </div>
                                {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                    Occasion Heading *
                  </label>
                  <input
                    required
                    minLength={2}
                    value={occasionTitle}
                    onChange={(e) => setOccasionTitle(e.target.value)}
                    placeholder="e.g. Happy Diwali!"
                    className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                    Email Subject *
                  </label>
                  <input
                    required
                    minLength={2}
                    value={occasionSubject}
                    onChange={(e) => setOccasionSubject(e.target.value)}
                    placeholder="Subject line"
                    className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                  Message *
                </label>
                <textarea
                  required
                  minLength={4}
                  rows={3}
                  value={occasionMessage}
                  onChange={(e) => setOccasionMessage(e.target.value)}
                  placeholder="Write your festive wishes, gym anniversary note, or schedule announcement..."
                  className="w-full p-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={sendingKey !== null}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-xs font-semibold cursor-pointer transition-colors"
                >
                  {sendingKey === 'occasion' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  {sendingKey === 'occasion' ? 'Sending...' : 'Send Occasion Email'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Email History */}
      <div className="rounded-xl bg-[#151820] border border-[#272C37] shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-[#222631] flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
            Email History ({filteredLogs.length})
          </div>
          <select
            value={historyFilter}
            onChange={(e) => setHistoryFilter(e.target.value)}
            className="h-8 px-2.5 rounded-md bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
          >
            <option value="ALL">All Types</option>
            <option value="WELCOME">Welcome</option>
            <option value="RENEWAL_CONFIRMATION">Renewal</option>
            <option value="EXPIRY_7_DAY">7-Day Expiry</option>
            <option value="EXPIRY_2_DAY">2-Day Expiry</option>
            <option value="EXPIRY_DAY">Expiry Day</option>
            <option value="EXPIRED">Expired</option>
            <option value="PENDING_FEE">Pending Fee</option>
            <option value="OCCASION">Occasion / Festival</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#222631] bg-[#111317]/80 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                <th className="py-3 px-4">Member</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Attempts / Notes</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222631] text-sm">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-xs text-[#9CA3AF]">
                    No email history recorded yet.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((n) => (
                  <tr key={n.id} className="hover:bg-[#1B1F28] transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-[#F8FAFC]">{n.memberName}</div>
                      <div className="text-xs text-[#9CA3AF]">{n.recipientEmail}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge value={n.notificationType} tone="slate" />
                      {n.subject && (
                        <div className="text-[11px] text-[#9CA3AF] mt-1">{n.subject}</div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge value={n.status} />
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#D1D5DB]">
                      <div>Attempt #{n.attemptCount}</div>
                      {n.sentAt && <div className="text-[#9CA3AF]">Sent {formatDate(n.sentAt)}</div>}
                      {n.lastError && <div className="text-rose-400">{n.lastError}</div>}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {n.status === 'FAILED' && hasPermission('settings.manage') && (
                        <button
                          type="button"
                          disabled={sendingKey !== null}
                          onClick={async () => {
                            setSendingKey(`retry_${n.id}`);
                            try {
                              const res = await retryNotification(n.id);
                              setFeedback({ ok: res.ok, text: res.message });
                            } finally {
                              setSendingKey(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-xs font-semibold cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" /> Retry Now
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
