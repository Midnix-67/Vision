import type React from 'react';
import { useEffect, useState } from 'react';
import { Eye, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { renderMarkdownSafe } from '../core/markdown';
import { parseRecurrencePhrase } from '../core/recurrence';
import { uid } from '../core/store';
import type { Priority, Task, TaskStatus } from '../core/types';

interface TaskDrawerProps {
  task: Task | null;
  onUpdate: (id: string, patch: Partial<Task>) => void;
  onToggleDone: (id: string) => void;
  onSnooze: (id: string, kind: '1h' | 'tomorrow' | 'nextWeek') => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

const STATUS_OPTIONS: Array<{ value: TaskStatus; label: string }> = [
  { value: 'todo', label: 'To Do' },
  { value: 'doing', label: 'Doing' },
  { value: 'someday', label: 'Someday' },
  { value: 'done', label: 'Done' },
];

export function TaskDrawer({ task, onUpdate, onToggleDone, onSnooze, onDelete, onClose }: TaskDrawerProps) {
  const [notesPreview, setNotesPreview] = useState(false);
  const [subtaskText, setSubtaskText] = useState('');
  const [tagsDraft, setTagsDraft] = useState('');
  const [recDraft, setRecDraft] = useState('');
  const [recError, setRecError] = useState<string | null>(null);

  useEffect(() => {
    if (!task) return;
    setTagsDraft(task.tags.join(', '));
    setRecDraft(task.recurrence?.label || '');
    setRecError(null);
  }, [task?.id, task?.tags, task?.recurrence?.label]);

  useEffect(() => {
    if (!task) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [task, onClose]);

  if (!task) return null;

  const commitTags = () => {
    const tags = tagsDraft
      .split(',')
      .map((s) => s.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean);
    onUpdate(task.id, { tags: [...new Set(tags)] });
  };

  const commitRecurrence = () => {
    const v = recDraft.trim();
    if (!v) {
      setRecError(null);
      onUpdate(task.id, { recurrence: null });
      return;
    }
    const { rule } = parseRecurrencePhrase(v);
    if (!rule) {
      setRecError('Unrecognized pattern — try "every weekday", "2nd Tuesday", "weekly", or "every 3 days after completion".');
      return;
    }
    setRecError(null);
    onUpdate(task.id, { recurrence: rule });
  };

  const handleAddSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    const title = subtaskText.trim();
    if (!title) return;
    onUpdate(task.id, { subtasks: [...task.subtasks, { id: uid(), title, done: false }] });
    setSubtaskText('');
  };

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px]"
      />
      <aside
        id="task-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Task details"
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l bg-card shadow-2xl animate-slide-in-right"
      >
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <strong className="text-sm font-semibold">Task Details</strong>
          <Button id="drawer-close" type="button" variant="ghost" size="icon-xs" onClick={onClose} aria-label="Close drawer">
            <X className="size-4" />
          </Button>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-muted-foreground">Title</span>
            <Input
              id="d-title"
              value={task.title}
              onChange={(e) => onUpdate(task.id, { title: e.target.value })}
              className="h-9 text-sm font-medium"
            />
          </label>

          {/* Segmented Status */}
          <div className="flex flex-col gap-1.5 text-xs">
            <span className="font-medium text-muted-foreground">Status</span>
            <div className="grid grid-cols-4 gap-1 rounded-lg border bg-muted/40 p-1">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    if ((opt.value === 'done') !== (task.status === 'done')) {
                      onToggleDone(task.id);
                    } else {
                      onUpdate(task.id, { status: opt.value });
                    }
                  }}
                  className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                    task.status === opt.value
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Segmented Priority */}
          <div className="flex flex-col gap-1.5 text-xs">
            <span className="font-medium text-muted-foreground">Priority</span>
            <div className="grid grid-cols-4 gap-1 rounded-lg border bg-muted/40 p-1">
              {([1, 2, 3, 4] as Priority[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onUpdate(task.id, { priority: p })}
                  className={`rounded-md py-1.5 font-mono text-xs font-semibold transition-colors ${
                    task.priority === p
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  P{p}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-muted-foreground">Due Date</span>
              <Input
                id="d-due"
                type="date"
                value={task.dueDate || ''}
                onChange={(e) => onUpdate(task.id, { dueDate: e.target.value || null })}
                className="h-8 text-xs"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-muted-foreground">Time</span>
              <Input
                id="d-time"
                type="time"
                value={task.dueTime || ''}
                onChange={(e) => onUpdate(task.id, { dueTime: e.target.value || null })}
                className="h-8 text-xs"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-muted-foreground">Time Block</span>
              <select
                id="d-block"
                className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                value={task.timeBlockHour ?? ''}
                onChange={(e) => onUpdate(task.id, { timeBlockHour: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">None</option>
                {Array.from({ length: 17 }, (_, i) => i + 6).map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-muted-foreground">Project</span>
              <Input
                id="d-project"
                value={task.project || ''}
                onChange={(e) => onUpdate(task.id, { project: e.target.value || null })}
                onBlur={(e) => onUpdate(task.id, { project: e.target.value.trim() || null })}
                placeholder="e.g. Work"
                className="h-8 text-xs"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-muted-foreground">Tags (comma-separated, Enter to apply)</span>
            <Input
              id="d-tags"
              value={tagsDraft}
              onChange={(e) => setTagsDraft(e.target.value)}
              onBlur={commitTags}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitTags();
                }
              }}
              placeholder="calls, deep-work"
              className="h-8 text-xs"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-muted-foreground">Recurrence (Enter to apply)</span>
            <Input
              id="d-rec"
              value={recDraft}
              onChange={(e) => {
                setRecDraft(e.target.value);
                if (recError) setRecError(null);
              }}
              onBlur={commitRecurrence}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitRecurrence();
                }
              }}
              placeholder="every weekday, 2nd Tuesday, weekly..."
              className="h-8 text-xs"
            />
            {recError && <span className="text-[11px] text-destructive">{recError}</span>}
          </label>

          <div className="flex flex-col gap-1.5 text-xs">
            <span className="font-medium text-muted-foreground">Snooze</span>
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" size="xs" variant="outline" onClick={() => onSnooze(task.id, '1h')}>
                +1 Hour
              </Button>
              <Button type="button" size="xs" variant="outline" onClick={() => onSnooze(task.id, 'tomorrow')}>
                Tomorrow
              </Button>
              <Button type="button" size="xs" variant="outline" onClick={() => onSnooze(task.id, 'nextWeek')}>
                Next Week
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 text-xs">
            <span className="font-medium text-muted-foreground">
              Subtasks ({task.subtasks.filter((s) => s.done).length}/{task.subtasks.length})
            </span>
            <ul className="subtask-list space-y-1.5">
              {task.subtasks.map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  <Checkbox
                    checked={s.done}
                    onCheckedChange={() =>
                      onUpdate(task.id, {
                        subtasks: task.subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)),
                      })
                    }
                  />
                  <span className={`flex-1 ${s.done ? 'text-muted-foreground line-through' : ''}`}>{s.title}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => onUpdate(task.id, { subtasks: task.subtasks.filter((x) => x.id !== s.id) })}
                  >
                    <X className="size-3" />
                  </Button>
                </li>
              ))}
            </ul>
            <form id="subtask-form" onSubmit={handleAddSubtask} className="flex gap-1.5">
              <Input
                id="subtask-input"
                value={subtaskText}
                onChange={(e) => setSubtaskText(e.target.value)}
                placeholder="Add subtask..."
                className="h-8 text-xs"
              />
              <Button type="submit" size="xs" variant="secondary" className="h-8">
                <Plus className="size-3" /> Add
              </Button>
            </form>
          </div>

          <div className="flex flex-col gap-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-muted-foreground">Notes (Markdown)</span>
              <Button
                id="toggle-md-preview"
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setNotesPreview((p) => !p)}
              >
                {notesPreview ? <Pencil className="size-3" /> : <Eye className="size-3" />}
                {notesPreview ? 'Edit' : 'Preview'}
              </Button>
            </div>
            {notesPreview ? (
              task.notes.trim() ? (
                <div
                  className="md-preview rounded-md border bg-muted/30 p-3 text-xs"
                  dangerouslySetInnerHTML={{ __html: renderMarkdownSafe(task.notes) }}
                />
              ) : (
                <div className="rounded-md border border-dashed bg-muted/20 p-3 text-xs italic text-muted-foreground">
                  No notes yet — switch to Edit to write Markdown.
                </div>
              )
            ) : (
              <Textarea
                id="d-notes"
                rows={4}
                value={task.notes}
                onChange={(e) => onUpdate(task.id, { notes: e.target.value })}
                placeholder="Supports **bold**, *italic*, `code`, - [ ] checklists, [links](https://...)"
                className="text-xs"
              />
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t px-5 py-3">
          <span className="text-[11px] text-muted-foreground">Press Esc to close</span>
          <Button
            id="d-delete"
            type="button"
            variant="destructive"
            size="xs"
            onClick={() => {
              onDelete(task.id);
              onClose();
            }}
          >
            <Trash2 className="size-3" /> Delete Task
          </Button>
        </div>
      </aside>
    </>
  );
}
