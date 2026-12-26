import React, { useEffect, useMemo, useState } from 'react';
import { addDays, format, startOfWeek } from 'date-fns';
import { Calendar as CalIcon, CheckCircle2, Circle, Plus, Trash2, GraduationCap } from 'lucide-react';
import { api } from '../lib/api';

export default function PlannerPage() {
  const [subjects, setSubjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [weekOffset, setWeekOffset] = useState(0);

  // Subject form
  const [subjName, setSubjName] = useState('');
  const [examDate, setExamDate] = useState('');

  // Task form
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [taskType, setTaskType] = useState('study');
  const [dueDate, setDueDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [priority, setPriority] = useState('medium');

  const loadData = async () => {
    const [s, t] = await Promise.all([api.getSubjects(), api.getTasks()]);
    setSubjects(s);
    setTasks(t);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddSubject = async (e) => {
    e.preventDefault();
    if (!subjName.trim()) return;
    await api.createSubject({ name: subjName.trim(), examDate: examDate || null });
    setSubjName('');
    setExamDate('');
    loadData();
  };

  const handleAddTask = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    await api.createTask({
      subjectId: subjectId ? Number(subjectId) : null,
      title: title.trim(),
      taskType,
      dueDate: dueDate || null,
      priority,
    });
    setTitle('');
    loadData();
  };

  const toggleTask = async (task) => {
    const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
    await api.updateTask(task.id, { status: nextStatus });
    loadData();
  };

  const weekDays = useMemo(() => {
    const start = addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), weekOffset * 7);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(start, i);
      const iso = format(d, 'yyyy-MM-dd');
      return {
        iso,
        label: format(d, 'EEE d'),
        isToday: iso === format(new Date(), 'yyyy-MM-dd'),
        items: tasks.filter((t) => t.due_date === iso),
      };
    });
  }, [tasks, weekOffset]);

  const upcomingExams = subjects
    .filter((s) => s.exam_date)
    .sort((a, b) => a.exam_date.localeCompare(b.exam_date));

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <h1 className="font-serif-editorial text-3xl font-semibold tracking-tight">Study Planner</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
          Organize subjects, schedule revision sessions, and track deadlines and upcoming exams.
        </p>
      </div>

      {/* Weekly Calendar Strip */}
      <section className="rounded-lg border p-5 space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <CalIcon className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
            Weekly Study Calendar
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button onClick={() => setWeekOffset((w) => w - 1)} className="px-2.5 py-1 rounded border cursor-pointer" style={{ borderColor: 'var(--border-subtle)' }}>
              Prev
            </button>
            <button onClick={() => setWeekOffset(0)} className="px-2.5 py-1 rounded border cursor-pointer" style={{ borderColor: 'var(--border-subtle)' }}>
              This Week
            </button>
            <button onClick={() => setWeekOffset((w) => w + 1)} className="px-2.5 py-1 rounded border cursor-pointer" style={{ borderColor: 'var(--border-subtle)' }}>
              Next
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {weekDays.map((day) => (
            <div
              key={day.iso}
              className="p-3 rounded-md border min-h-[120px] flex flex-col"
              style={{
                backgroundColor: day.isToday ? 'var(--accent-soft)' : 'var(--bg-page)',
                borderColor: day.isToday ? 'var(--accent)' : 'var(--border-subtle)',
              }}
            >
              <span className="text-xs font-mono-num font-semibold mb-2">{day.label}</span>
              <div className="space-y-1.5 flex-1">
                {day.items.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => toggleTask(item)}
                    className={`text-[11px] px-2 py-1 rounded border cursor-pointer truncate ${
                      item.status === 'completed' ? 'line-through opacity-60' : ''
                    }`}
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                    title={item.title}
                  >
                    {item.title}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Tasks Column */}
        <div className="lg:col-span-7 space-y-4">
          <form
            onSubmit={handleAddTask}
            className="p-5 rounded-lg border space-y-3"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <h2 className="text-sm font-semibold">Add Study Task or Revision Session</h2>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Review Chapter 4 Flashcards"
              className="w-full px-3 py-2 rounded-md border text-sm bg-transparent"
              style={{ borderColor: 'var(--border-subtle)' }}
              required
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="px-2.5 py-2 rounded-md border text-xs"
                style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="">General</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value)}
                className="px-2.5 py-2 rounded-md border text-xs"
                style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="study">Study</option>
                <option value="revision">Revision</option>
                <option value="assignment">Assignment</option>
              </select>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="px-2.5 py-2 rounded-md border text-xs"
                style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="low">Low Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="high">High Priority</option>
              </select>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="px-2.5 py-2 rounded-md border text-xs bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Plus className="w-3.5 h-3.5" /> Add Task
              </button>
            </div>
          </form>

          <div className="rounded-lg border divide-y" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
            {tasks.length === 0 ? (
              <div className="p-6 text-xs text-center" style={{ color: 'var(--text-secondary)' }}>
                No tasks scheduled yet.
              </div>
            ) : (
              tasks.map((t) => (
                <div key={t.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <button onClick={() => toggleTask(t)} className="flex items-center gap-3 text-left min-w-0 cursor-pointer">
                    {t.status === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--success)' }} />
                    ) : (
                      <Circle className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                    )}
                    <div className="min-w-0">
                      <p className={`text-sm font-medium truncate ${t.status === 'completed' ? 'line-through opacity-60' : ''}`}>
                        {t.title}
                      </p>
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {t.subject_name || 'General'} &middot; {t.task_type} &middot; {t.priority}
                        {t.due_date ? ` · Due ${t.due_date}` : ''}
                      </p>
                    </div>
                  </button>
                  <button
                    onClick={() => api.deleteTask(t.id).then(loadData)}
                    className="p-1.5 rounded hover:opacity-80 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    aria-label="Delete task"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Subjects & Upcoming Exams */}
        <div className="lg:col-span-5 space-y-4">
          <form
            onSubmit={handleAddSubject}
            className="p-5 rounded-lg border space-y-3"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <h2 className="text-sm font-semibold">Subjects &amp; Exam Dates</h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={subjName}
                onChange={(e) => setSubjName(e.target.value)}
                placeholder="Subject name"
                className="flex-1 px-3 py-2 rounded-md border text-sm bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
                required
              />
              <input
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="px-2.5 py-2 rounded-md border text-xs bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
                title="Optional exam date"
              />
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-3.5 py-1.5 rounded-md text-xs font-medium text-white cursor-pointer" style={{ backgroundColor: 'var(--accent)' }}>
                Save Subject
              </button>
            </div>
          </form>

          <div className="rounded-lg border divide-y" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
            <div className="px-4 py-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              <GraduationCap className="w-4 h-4" /> Upcoming Exams &amp; Subjects
            </div>
            {subjects.length === 0 ? (
              <div className="p-5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                Add subjects above to track exam dates.
              </div>
            ) : (
              (upcomingExams.length ? upcomingExams : subjects).map((s) => (
                <div key={s.id} className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="font-medium">{s.name}</span>
                  <div className="flex items-center gap-3">
                    {s.exam_date && (
                      <span className="font-mono-num text-xs px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                        Exam: {s.exam_date}
                      </span>
                    )}
                    <button
                      onClick={() => api.deleteSubject(s.id).then(loadData)}
                      className="p-1 cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
