import type { StaffPermission } from '../../types/gymflow';

export interface PermissionMeta {
  key: StaffPermission;
  label: string;
  group: string;
  description: string;
}

export const ALL_PERMISSIONS: PermissionMeta[] = [
  { key: 'dashboard.view', label: 'View Dashboard', group: 'Core', description: 'Access operations dashboard KPIs.' },
  { key: 'members.view', label: 'View Members', group: 'Members', description: 'Read member directory & permitted profiles.' },
  { key: 'members.create', label: 'Add Members', group: 'Members', description: 'Register new walk-in members.' },
  { key: 'members.edit', label: 'Edit Members', group: 'Members', description: 'Update member details & photos.' },
  { key: 'members.delete', label: 'Archive / Delete Members', group: 'Members', description: 'Archive or reactivate member profiles.' },
  { key: 'memberships.view', label: 'View Memberships & Plans', group: 'Memberships', description: 'Inspect plan templates and expiry tabs.' },
  { key: 'memberships.create', label: 'Assign Memberships', group: 'Memberships', description: 'Enroll members into plans.' },
  { key: 'memberships.edit', label: 'Send Expiry Emails & Edit Plans', group: 'Memberships', description: 'Send expiry/renewal reminders and manage plan status.' },
  { key: 'payments.view', label: 'View Payment History', group: 'Payments', description: 'View transaction ledger & member payment history.' },
  { key: 'payments.create', label: 'Record Payments', group: 'Payments', description: 'Collect full/partial member payments and receipts.' },
  { key: 'tasks.manage', label: 'Manage Assigned Tasks', group: 'Tasks', description: 'Update own assigned tasks & completion notes.' },
  { key: 'reports.view', label: 'Reports Permission (Owner Gated)', group: 'Analytics', description: 'Overall profit & financial reports remain Owner-only.' },
  { key: 'staff.view', label: 'View Staff Directory', group: 'Admin', description: 'Read non-confidential staff directory details.' },
  { key: 'staff.manage', label: 'Staff Admin Support (Owner Gated)', group: 'Admin', description: 'Account creation, salaries & permissions remain Owner-only.' },
  { key: 'settings.manage', label: 'Email Occasions & Reminders', group: 'Admin', description: 'Send occasion emails and manage reminder dispatches (Gym Settings is Owner-only).' },
];
