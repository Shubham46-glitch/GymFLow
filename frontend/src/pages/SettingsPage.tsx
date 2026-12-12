import React, { useState } from 'react';
import { Save } from 'lucide-react';
import { useGymFlow } from '../context/GymFlowContext';

export const SettingsPage: React.FC = () => {
  const { gym, isOwner, updateGymSettings } = useGymFlow();
  const [name, setName] = useState(gym.name);
  const [phone, setPhone] = useState(gym.phone);
  const [email, setEmail] = useState(gym.email);
  const [address, setAddress] = useState(gym.address);
  const [timezone, setTimezone] = useState(gym.timezone);
  const [reminders, setReminders] = useState(gym.reminderSettings);
  const [saved, setSaved] = useState(false);

  if (!isOwner) {
    return (
      <div className="rounded-xl bg-[#151820] border border-[#272C37] p-8 text-center text-sm text-[#9CA3AF]">
        Only the Gym Owner can modify gym settings.
      </div>
    );
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateGymSettings({ name, phone, email, address, timezone, reminderSettings: reminders });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">Gym Settings</h1>
        <p className="text-sm text-[#9CA3AF]">
          Tenant configuration for {gym.id}, local timezone boundaries, and automated reminder toggles.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-5">
        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-5 shadow-sm space-y-4">
          <h2 className="text-sm font-semibold text-[#F8FAFC]">Gym Profile</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Gym Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Phone</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
                Reply-To Email
              </label>
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Timezone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New_York</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Address</label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F97316]"
            />
          </div>
        </div>

        <div className="rounded-xl bg-[#151820] border border-[#272C37] p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-semibold text-[#F8FAFC]">Automated Email Triggers</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(
              [
                ['welcomeEnabled', 'Welcome Email'],
                ['renewalEnabled', 'Renewal Confirmation Email'],
                ['expiry7DayEnabled', '7-Day Expiry Reminder'],
                ['expiry2DayEnabled', '2-Day Expiry Reminder'],
                ['expiryDayEnabled', 'Expiry-Day Reminder'],
                ['expiredEnabled', 'Expired Membership Notice'],
                ['pendingFeeEnabled', 'Pending Fee Reminder'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-xs font-medium text-[#D1D5DB] cursor-pointer"
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={reminders[key]}
                  onChange={(e) =>
                    setReminders({ ...reminders, [key]: e.target.checked })
                  }
                  className="accent-[#F97316]"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] text-xs font-semibold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save Settings
          </button>
          {saved && <span className="text-xs font-semibold text-emerald-400">Settings saved.</span>}
        </div>
      </form>
    </div>
  );
};
