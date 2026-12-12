import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Edit3,
  Loader2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { Modal } from '../Modal';
import { StatusBadge } from '../StatusBadge';
import {
  createStaffTaskApi,
  deleteStaffTaskApi,
  listStaffTasksApi,
  updateAssignedTaskProgressApi,
  updateStaffTaskApi,
} from '../../services/staffApi';
import type { StaffRecord, StaffTask, TaskPriority } from '../../types/gymflow';
import { formatDate } from '../../utils/format';

interface StaffTasksTabProps {
  isOwner: boolean;
  canUpdateAssigned: boolean;
  staffRecords: StaffRecord[];
  onNotify: (type: 'ok' | 'err', text: string) => void;
  onRefreshSummary: () => void;
}

export const StaffTasksTab: React.FC<StaffTasksTabProps> = ({
  isOwner,
  canUpdateAssigned,
  staffRecords,
  onNotify,
  onRefreshSummary,
}) => {
  const [tasks, setTasks] = useState<StaffTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [staffFilter, setStaffFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [dueBefore, setDueBefore] = useState('');
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StaffTask | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    title: '',
    description: '',
    assignedStaffRecordId: staffRecords[0]?.id ?? '',
    priority: 'MEDIUM' as TaskPriority,
    dueDate: new Date().toISOString().slice(0, 10),
  });

  const [progressTarget, setProgressTarget] = useState<StaffTask | null>(null);
  const [progressStatus, setProgressStatus] = useState<'PENDING' | 'IN_PROGRESS' | 'COMPLETED'>(
    'IN_PROGRESS'
  );
  const [completionNotes, setCompletionNotes] = useState('');
  const [updatingProgress, setUpdatingProgress] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    const res = await listStaffTasksApi({
      staffRecordId: staffFilter,
      statusFilter,
      priority: priorityFilter,
      dueBefore: dueBefore || undefined,
      search,
    });
    if (res.ok && res.data) {
      setTasks(res.data);
    }
    setLoading(false);
  }, [staffFilter, statusFilter, priorityFilter, dueBefore, search]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const openCreate = () => {
    setEditTarget(null);
    setFormError('');
    setForm({
      title: '',
      description: '',
      assignedStaffRecordId: staffRecords[0]?.id ?? '',
      priority: 'MEDIUM',
      dueDate: new Date().toISOString().slice(0, 10),
    });
    setFormOpen(true);
  };

  const openEdit = (t: StaffTask) => {
    setEditTarget(t);
    setFormError('');
    setForm({
      title: t.title,
      description: t.description,
      assignedStaffRecordId: t.assignedStaffRecordId,
      priority: t.priority,
      dueDate: t.dueDate,
    });
    setFormOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    setSaving(true);
    try {
      const res = editTarget
        ? await updateStaffTaskApi(editTarget.id, form)
        : await createStaffTaskApi(form);
      if (!res.ok || !res.data) {
        setFormError(res.error ?? 'Failed to save task.');
        return;
      }
      setFormOpen(false);
      onNotify('ok', editTarget ? `Updated task "${res.data.title}".` : `Assigned task "${res.data.title}".`);
      await loadTasks();
      onRefreshSummary();
    } finally {
      setSaving(false);
    }
  };

  const openProgressModal = (t: StaffTask, presetStatus: 'IN_PROGRESS' | 'COMPLETED') => {
    setProgressTarget(t);
    setProgressStatus(presetStatus);
    setCompletionNotes(t.completionNotes ?? '');
  };

  const handleProgressSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!progressTarget || updatingProgress) return;
    setUpdatingProgress(true);
    try {
      const res = await updateAssignedTaskProgressApi(progressTarget.id, {
        status: progressStatus,
        completionNotes: completionNotes.trim() || undefined,
      });
      if (!res.ok || !res.data) {
        onNotify('err', res.error ?? 'Failed to update task progress.');
        return;
      }
      setProgressTarget(null);
      onNotify('ok', `Task "${res.data.title}" marked ${res.data.status.replace('_', ' ')}.`);
      await loadTasks();
      onRefreshSummary();
    } finally {
      setUpdatingProgress(false);
    }
  };

  const handleDelete = async (t: StaffTask) => {
    const res = await deleteStaffTaskApi(t.id);
    if (!res.ok) {
      onNotify('err', res.error ?? 'Failed to delete task.');
      return;
    }
    onNotify('ok', `Removed task "${t.title}".`);
    await loadTasks();
    onRefreshSummary();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-2 flex-1">
          <div className="relative min-w-[200px] flex-1">
            <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search task title or staff..."
              className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC] placeholder-[#6B7280] focus:outline-none focus:border-[#F97316]"
            />
          </div>

          {isOwner && (
            <select
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC]"
            >
              <option value="ALL">All Staff</option>
              {staffRecords.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.staffId})
                </option>
              ))}
            </select>
          )}

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC]"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="COMPLETED">Completed</option>
            <option value="OVERDUE">Overdue</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC]"
          >
            <option value="ALL">All Priorities</option>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent</option>
          </select>

          <input
            type="date"
            value={dueBefore}
            onChange={(e) => setDueBefore(e.target.value)}
            title="Filter tasks due on or before date"
            className="h-9 px-2.5 rounded-lg bg-[#151820] border border-[#272C37] text-xs text-[#F8FAFC]"
          />
        </div>

        {isOwner && (
          <button
            type="button"
            disabled={staffRecords.length === 0}
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-[#111317] text-xs font-semibold cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" /> Create Task
          </button>
        )}
      </div>

      <div className="rounded-xl bg-[#151820] border border-[#272C37] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#222631] bg-[#111317]/80 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                <th className="py-3 px-4">Task Details</th>
                <th className="py-3 px-4">Assigned Staff</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Deadline</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222631] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#9CA3AF]">
                    <Loader2 className="w-4 h-4 animate-spin inline mr-2 text-[#F97316]" /> Loading tasks...
                  </td>
                </tr>
              ) : tasks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#9CA3AF]">
                    <ClipboardList className="w-7 h-7 text-[#F97316] mx-auto mb-2" />
                    No tasks match the current filters.
                  </td>
                </tr>
              ) : (
                tasks.map((t) => (
                  <tr key={t.id} className="hover:bg-[#1B1F28] transition-colors">
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="font-semibold text-[#F8FAFC] text-sm">{t.title}</div>
                      {t.description && (
                        <div className="text-[#9CA3AF] mt-0.5 line-clamp-2">{t.description}</div>
                      )}
                      {t.completionNotes && (
                        <div className="mt-1 text-[11px] text-emerald-400">
                          Note: {t.completionNotes}
                          {t.completedAt ? ` • ${formatDate(t.completedAt.slice(0, 10))}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-[#F8FAFC]">{t.assignedStaffName}</div>
                      <div className="text-[11px] text-[#9CA3AF] font-mono">
                        {t.assignedStaffId} • {t.assignedStaffDesignation}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge value={t.priority} />
                    </td>
                    <td className="py-3.5 px-4 tabular-nums text-[#D1D5DB]">
                      {formatDate(t.dueDate)}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge value={t.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {(isOwner || canUpdateAssigned) && t.status !== 'COMPLETED' && (
                          <>
                            {t.status !== 'IN_PROGRESS' && (
                              <button
                                type="button"
                                onClick={() => openProgressModal(t, 'IN_PROGRESS')}
                                className="px-2.5 py-1 rounded-md border border-sky-500/35 bg-sky-500/12 text-sky-300 hover:bg-sky-500/20 font-semibold cursor-pointer"
                              >
                                Start
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openProgressModal(t, 'COMPLETED')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/35 bg-emerald-500/12 text-emerald-400 hover:bg-emerald-500/20 font-semibold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Complete
                            </button>
                          </>
                        )}
                        {isOwner && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(t)}
                              title="Edit or reassign task"
                              className="p-1.5 rounded-md border border-[#272C37] bg-[#111317] hover:border-[#F97316] text-[#D1D5DB] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(t)}
                              title="Delete task"
                              className="p-1.5 rounded-md border border-rose-500/25 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Owner Create / Edit / Reassign Task Modal */}
      <Modal
        open={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editTarget ? 'Edit / Reassign Task' : 'Assign New Staff Task'}
        subtitle="Track operational floor duties with priority levels and deadlines."
      >
        <form onSubmit={handleSaveTask} className="space-y-3.5">
          {formError && (
            <div className="p-2.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-xs text-rose-400">
              {formError}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Task Title *</label>
            <input
              required
              minLength={2}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Call 5 expiring members & confirm renewals"
              className="w-full h-10 px-3 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Description</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Detailed checklist or instructions..."
              className="w-full p-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Assign To *</label>
              <select
                required
                value={form.assignedStaffRecordId}
                onChange={(e) => setForm({ ...form, assignedStaffRecordId: e.target.value })}
                className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
              >
                {staffRecords.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.staffId})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Priority *</label>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })}
                className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">Deadline *</label>
              <input
                type="date"
                required
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#272C37] text-xs font-semibold text-[#9CA3AF] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-xs font-semibold cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {saving ? 'Saving...' : editTarget ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Task Progress / Completion Modal */}
      <Modal
        open={Boolean(progressTarget)}
        onClose={() => !updatingProgress && setProgressTarget(null)}
        title="Update Task Progress"
        subtitle={progressTarget?.title ?? ''}
      >
        <form onSubmit={handleProgressSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">New Status *</label>
            <select
              value={progressStatus}
              onChange={(e) =>
                setProgressStatus(e.target.value as 'PENDING' | 'IN_PROGRESS' | 'COMPLETED')
              }
              className="w-full h-10 px-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-sm text-[#F8FAFC]"
            >
              <option value="PENDING">Pending</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#D1D5DB] mb-1">
              Completion / Progress Notes
            </label>
            <textarea
              rows={3}
              value={completionNotes}
              onChange={(e) => setCompletionNotes(e.target.value)}
              placeholder="Summarize work completed or blockers..."
              className="w-full p-2.5 rounded-lg bg-[#111317] border border-[#272C37] text-xs text-[#F8FAFC]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={updatingProgress}
              onClick={() => setProgressTarget(null)}
              className="px-4 py-2 rounded-lg border border-[#272C37] text-xs font-semibold text-[#9CA3AF] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updatingProgress}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-[#111317] text-xs font-semibold cursor-pointer"
            >
              {updatingProgress && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Update Progress
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
