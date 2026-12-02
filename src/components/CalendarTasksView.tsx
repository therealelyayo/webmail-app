import { useState } from 'react';
import { Calendar, CheckCircle2, Circle, Clock, Lock, Plus } from 'lucide-react';
import type {
  CalendarEvent,
  TaskPriority,
  TaskStatus,
  WorkspaceTask,
} from '../types/workspace';

interface CalendarTasksViewProps {
  events: CalendarEvent[];
  tasks: WorkspaceTask[];
  onCreateEvent: (input: {
    title: string;
    startIso: string;
    endIso: string;
    timezone: string;
    location: string;
    attendees: string[];
    isEncrypted: boolean;
  }) => Promise<void>;
  onCreateTask: (input: {
    title: string;
    priority: TaskPriority;
    dueDate: string;
    assignee: string;
  }) => Promise<void>;
  onUpdateTaskStatus: (id: string, status: TaskStatus) => void;
}

export function CalendarTasksView({
  events,
  tasks,
  onCreateEvent,
  onCreateTask,
  onUpdateTaskStatus,
}: CalendarTasksViewProps) {
  const [taskFilter, setTaskFilter] = useState<'all' | 'todo' | 'in_progress' | 'done'>('all');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium');
  const [taskDue, setTaskDue] = useState('2026-12-05');
  const [taskAssignee, setTaskAssignee] = useState('Elena Rostova');

  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('2026-12-04');
  const [eventTime, setEventTime] = useState('15:00');
  const [eventTimezone, setEventTimezone] = useState('UTC');
  const [eventLocation, setEventLocation] = useState('Encrypted Bridge');

  const visibleTasks = tasks.filter((t) => {
    if (t.status === 'archived') return false;
    if (taskFilter === 'all') return true;
    return t.status === taskFilter;
  });

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    await onCreateTask({
      title: taskTitle.trim(),
      priority: taskPriority,
      dueDate: taskDue,
      assignee: taskAssignee,
    });
    setTaskTitle('');
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim()) return;
    const startIso = `${eventDate}T${eventTime}:00.000Z`;
    const endDate = new Date(new Date(startIso).getTime() + 45 * 60 * 1000).toISOString();
    await onCreateEvent({
      title: eventTitle.trim(),
      startIso,
      endIso: endDate,
      timezone: eventTimezone,
      location: eventLocation,
      attendees: ['team@webmailclient.ai'],
      isEncrypted: true,
    });
    setEventTitle('');
  };

  const nextStatus = (current: TaskStatus): TaskStatus => {
    if (current === 'todo') return 'in_progress';
    if (current === 'in_progress') return 'done';
    return 'todo';
  };

  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-[#0B0F17] px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
          <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white tracking-tight">
            Calendar Sync & Task Management
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Coordinate encrypted schedules across global time zones and track action items linked to email threads.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Encrypted Calendar Column */}
          <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Synced Team Calendar
                </h2>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {events.length} scheduled
              </span>
            </div>

            <form
              onSubmit={handleAddEvent}
              className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-3"
            >
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                New encrypted meeting
                <input
                  type="text"
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="e.g. Incident Response Tabletop"
                  className="mt-1 w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <input
                  type="date"
                  aria-label="Event date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
                <input
                  type="time"
                  aria-label="Event start time"
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
                <select
                  aria-label="Timezone"
                  value={eventTimezone}
                  onChange={(e) => setEventTimezone(e.target.value)}
                  className="col-span-2 sm:col-span-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="UTC">UTC</option>
                  <option value="America/Los_Angeles">America/Los_Angeles</option>
                  <option value="America/New_York">America/New_York</option>
                  <option value="Europe/Stockholm">Europe/Stockholm</option>
                  <option value="Asia/Tokyo">Asia/Tokyo</option>
                </select>
              </div>
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  aria-label="Meeting location"
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                  placeholder="Room or link"
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Schedule Event
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {events.map((evt) => (
                <div key={evt.id} className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {evt.title}
                    </p>
                    <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {new Date(evt.startIso).toLocaleString([], {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {evt.timezone}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {evt.location} · {evt.attendees.length} participant{evt.attendees.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  {evt.isEncrypted && (
                    <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 shrink-0">
                      <Lock className="w-3.5 h-3.5" />
                      E2EE
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Tasks Column */}
          <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Team Tasks
              </h2>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-900 rounded-lg">
                {(['all', 'todo', 'in_progress', 'done'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setTaskFilter(status)}
                    className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      taskFilter === status
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {status === 'in_progress'
                      ? 'Active'
                      : status === 'todo'
                      ? 'To Do'
                      : status === 'done'
                      ? 'Done'
                      : 'All'}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleAddTask}
              className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-3"
            >
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                New task
                <input
                  type="text"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="e.g. Audit custom domain DKIM selectors"
                  className="mt-1 w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  aria-label="Task priority"
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="high">High priority</option>
                  <option value="medium">Medium priority</option>
                  <option value="low">Low priority</option>
                </select>
                <input
                  type="date"
                  aria-label="Task due date"
                  value={taskDue}
                  onChange={(e) => setTaskDue(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  aria-label="Task assignee"
                  value={taskAssignee}
                  onChange={(e) => setTaskAssignee(e.target.value)}
                  placeholder="Assignee"
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Task
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleTasks.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No tasks in this status view.
                </div>
              ) : (
                visibleTasks.map((task) => (
                  <div key={task.id} className="p-4 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => onUpdateTaskStatus(task.id, nextStatus(task.status))}
                        aria-label={`Cycle status for "${task.title}"`}
                        className="mt-0.5 text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 shrink-0"
                      >
                        {task.status === 'done' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        ) : task.status === 'in_progress' ? (
                          <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        ) : (
                          <Circle className="w-4 h-4" />
                        )}
                      </button>
                      <div className="min-w-0 space-y-0.5">
                        <p
                          className={`text-sm font-medium ${
                            task.status === 'done'
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {task.assignee} · Due <span className="font-mono tabular-nums">{task.dueDate}</span> ·{' '}
                          <span
                            className={
                              task.priority === 'high'
                                ? 'text-red-600 dark:text-red-400 font-medium'
                                : ''
                            }
                          >
                            {task.priority}
                          </span>
                        </p>
                      </div>
                    </div>
                    <select
                      aria-label={`Status for ${task.title}`}
                      value={task.status}
                      onChange={(e) => onUpdateTaskStatus(task.id, e.target.value as TaskStatus)}
                      className="text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 shrink-0"
                    >
                      <option value="todo">To Do</option>
                      <option value="in_progress">In Progress</option>
                      <option value="done">Done</option>
                    </select>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
