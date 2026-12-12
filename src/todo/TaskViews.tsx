import { useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  GripVertical,
  Moon,
  MoreHorizontal,
  Play,
  Plus,
  Repeat,
  SearchX,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { isOverdue, isSnoozed } from '../core/filters';
import { toLocalDateStr } from '../core/recurrence';
import type { AppState, DisplayMode, Priority, Task, TaskStatus, ViewId } from '../core/types';

const PRIO_CLASSES: Record<Priority, string> = {
  1: 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300',
  2: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  3: 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  4: 'border-border bg-muted/70 text-muted-foreground',
};

interface TaskViewsProps {
  tasks: Task[];
  state: AppState;
  view: ViewId;
  displayMode: DisplayMode;
  searchQuery: string;
  selectedIds: Set<string>;
  focusedTaskId: string | null;
  onToggleTask: (id: string) => void;
  onToggleBulkSelect: (id: string) => void;
  onOpenTask: (id: string) => void;
  onFocusTask: (task: Task) => void;
  onSnoozeTomorrow: (id: string) => void;
  onUpdateStatus: (id: string, status: TaskStatus) => void;
  onSetTimeBlock: (id: string, hour: number | null) => void;
  onReorderTask: (draggedId: string, targetId: string) => void;
  onBulkAction: (action: 'complete' | 'someday' | 'todo' | 'tag' | 'delete' | 'clear') => void;
  onClearSearch: () => void;
  onOpenQuickCapture: () => void;
}

export function TaskViews({
  tasks,
  state,
  view,
  displayMode,
  searchQuery,
  selectedIds,
  focusedTaskId,
  onToggleTask,
  onToggleBulkSelect,
  onOpenTask,
  onFocusTask,
  onSnoozeTomorrow,
  onUpdateStatus,
  onSetTimeBlock,
  onReorderTask,
  onBulkAction,
  onClearSearch,
  onOpenQuickCapture,
}: TaskViewsProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);
  const [dragOverHour, setDragOverHour] = useState<number | 'none' | null>(null);
  const [justToggledId, setJustToggledId] = useState<string | null>(null);

  const todayStr = toLocalDateStr();
  const todayActiveCount = state.tasks.filter(
    (t) => t.status !== 'done' && t.status !== 'someday' && !isSnoozed(t) && t.dueDate === todayStr
  ).length;

  const softCapBanner =
    view === 'today' && todayActiveCount > state.settings.dailySoftCap ? (
      <div
        role="status"
        className="softcap-banner mb-3 flex items-center justify-between rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-300"
      >
        <span>
          Today has <strong>{todayActiveCount}</strong> active tasks (soft cap: {state.settings.dailySoftCap}). Consider
          moving lower-priority items to <em>Someday</em> or snoozing.
        </span>
      </div>
    ) : null;

  const bulkBar =
    selectedIds.size > 0 ? (
      <div className="bulk-bar mb-3 flex flex-wrap items-center gap-1.5 rounded-lg border bg-muted/60 px-3 py-2 animate-fade-up">
        <span className="mr-1 text-xs font-medium">
          <strong>{selectedIds.size}</strong> selected
        </span>
        <Button type="button" size="xs" variant="secondary" data-bulk-action="complete" onClick={() => onBulkAction('complete')}>
          Complete
        </Button>
        <Button type="button" size="xs" variant="secondary" data-bulk-action="someday" onClick={() => onBulkAction('someday')}>
          Move to Someday
        </Button>
        <Button type="button" size="xs" variant="secondary" data-bulk-action="todo" onClick={() => onBulkAction('todo')}>
          Move to To Do
        </Button>
        <Button type="button" size="xs" variant="secondary" data-bulk-action="tag" onClick={() => onBulkAction('tag')}>
          <Tag className="size-3" /> Tag
        </Button>
        <Button type="button" size="xs" variant="destructive" data-bulk-action="delete" onClick={() => onBulkAction('delete')}>
          <Trash2 className="size-3" /> Delete
        </Button>
        <Button type="button" size="xs" variant="ghost" data-bulk-action="clear" onClick={() => onBulkAction('clear')}>
          Clear
        </Button>
      </div>
    ) : null;

  const handleCompleteToggle = (id: string) => {
    setJustToggledId(id);
    window.setTimeout(() => setJustToggledId((cur) => (cur === id ? null : cur)), 240);
    onToggleTask(id);
  };

  const renderRow = (t: Task) => {
    const overdue = isOverdue(t, todayStr);
    const snoozed = isSnoozed(t);
    const subDone = t.subtasks.filter((s) => s.done).length;
    const isDone = t.status === 'done';
    const isFocused = focusedTaskId === t.id;
    const isSelected = selectedIds.has(t.id);
    const showBulkAlways = selectedIds.size > 0 || isSelected;

    return (
      <li
        key={t.id}
        draggable
        data-task-id={t.id}
        onDragStart={(e) => {
          setDraggedId(t.id);
          e.dataTransfer.setData('text/plain', t.id);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (dragOverTaskId !== t.id) setDragOverTaskId(t.id);
        }}
        onDragLeave={() => {
          if (dragOverTaskId === t.id) setDragOverTaskId(null);
        }}
        onDragEnd={() => {
          setDraggedId(null);
          setDragOverTaskId(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const sourceId = draggedId || e.dataTransfer.getData('text/plain');
          if (sourceId && sourceId !== t.id) {
            e.stopPropagation();
            onReorderTask(sourceId, t.id);
          }
          setDraggedId(null);
          setDragOverTaskId(null);
        }}
        className={`task-row group flex items-center gap-2.5 px-3 py-2.5 transition-colors hover:bg-accent/45 focus-within:bg-accent/35 ${
          isDone ? 'is-done opacity-60' : ''
        } ${isFocused ? 'is-focused bg-accent/55 ring-2 ring-inset ring-primary/60' : ''} ${
          dragOverTaskId === t.id && draggedId !== t.id ? 'border-t-2 border-t-primary bg-primary/5' : ''
        }`}
      >
        <GripVertical className="size-3.5 shrink-0 cursor-grab text-muted-foreground/45 opacity-0 transition-opacity group-hover:opacity-100" />
        <Checkbox
          data-bulk-select={t.id}
          checked={isSelected}
          onCheckedChange={() => onToggleBulkSelect(t.id)}
          aria-label={`Select ${t.title}`}
          className={`touch-visible transition-opacity ${
            showBulkAlways ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
          }`}
        />
        <Checkbox
          data-toggle-task={t.id}
          checked={isDone}
          onCheckedChange={() => handleCompleteToggle(t.id)}
          aria-label={`Complete ${t.title}`}
          className={`rounded-full ${justToggledId === t.id ? 'animate-check-pop' : ''}`}
        />
        <span
          title={`Priority P${t.priority}`}
          aria-label={`Priority P${t.priority}`}
          className={`inline-block size-2.5 shrink-0 rounded-full ${
            t.priority === 1
              ? 'bg-primary ring-3 ring-primary/20'
              : t.priority === 2
                ? 'bg-amber-500'
                : t.priority === 3
                  ? 'bg-sky-500/80'
                  : 'border border-muted-foreground/45 bg-transparent'
          }`}
        />

        <div
          role="button"
          tabIndex={0}
          data-open-task={t.id}
          onClick={() => onOpenTask(t.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenTask(t.id);
            }
          }}
          className="task-main min-w-0 flex-1 cursor-pointer text-left"
        >
          <div className={`text-[15px] leading-snug font-medium ${isDone ? 'line-through' : ''}`}>{t.title}</div>
          {(t.dueDate ||
            t.timeBlockHour !== null ||
            t.recurrence ||
            snoozed ||
            t.subtasks.length > 0 ||
            t.project ||
            t.tags.length > 0) && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
              {t.dueDate && (
                <span className={`inline-flex items-center gap-1 ${overdue ? 'font-medium text-destructive' : ''}`}>
                  <CalendarClock className="size-3" />
                  <span className="font-mono text-[11px] tabular-nums">
                    {t.dueDate}
                    {t.dueTime ? ` ${t.dueTime}` : ''}
                  </span>
                </span>
              )}
              {t.timeBlockHour !== null && (
                <span className="font-mono text-[11px] font-medium text-primary tabular-nums">
                  {String(t.timeBlockHour).padStart(2, '0')}:00
                </span>
              )}
              {t.recurrence && (
                <span className="inline-flex items-center gap-1 text-[11px]">
                  <Repeat className="size-3" />
                  {t.recurrence.label}
                </span>
              )}
              {snoozed && <span className="text-[11px] italic">snoozed</span>}
              {t.subtasks.length > 0 && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums">
                  <CheckSquare className="size-3" />
                  {subDone}/{t.subtasks.length}
                </span>
              )}
              {t.project && <span className="text-[11px] font-medium text-foreground/75">@{t.project}</span>}
              {t.tags.slice(0, 4).map((tag) => (
                <Badge key={tag} variant="secondary" className="h-4.5 px-1.5 text-[11px] font-normal">
                  #{tag}
                </Badge>
              ))}
              {t.tags.length > 4 && <span className="text-[11px]">+{t.tags.length - 4}</span>}
            </div>
          )}
        </div>

        <div className="touch-visible flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            data-focus-task={t.id}
            onClick={() => onFocusTask(t)}
            title="Link to Pomodoro"
            className="touch-target"
          >
            <Play className="size-3" />
            Focus
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            data-snooze-tomorrow={t.id}
            onClick={() => onSnoozeTomorrow(t.id)}
            title="Snooze to tomorrow"
            className="touch-target"
          >
            <Moon className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            data-open-task={t.id}
            onClick={() => onOpenTask(t.id)}
            title="Edit details"
            className="touch-target"
          >
            <MoreHorizontal className="size-3.5" />
          </Button>
        </div>
      </li>
    );
  };

  if (displayMode === 'board') {
    const cols: Array<{ status: TaskStatus; label: string }> = [
      { status: 'todo', label: 'To Do' },
      { status: 'doing', label: 'Doing' },
      { status: 'someday', label: 'Someday / Maybe' },
    ];
    const showAllBoardCols =
      !searchQuery.trim() && !state.settings.focusMode && (view === 'today' || view === 'all');
    const source = showAllBoardCols
      ? [...tasks, ...state.tasks.filter((t) => t.status === 'someday')]
      : tasks;

    return (
      <>
        {softCapBanner}
        {bulkBar}
        <div className="kanban-board grid grid-cols-1 gap-3 md:grid-cols-3">
          {cols.map((col) => {
            const colTasks = source.filter((t) => t.status === col.status);
            const isDropTarget = dragOverStatus === col.status;
            return (
              <section
                key={col.status}
                data-drop-status={col.status}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStatus !== col.status) setDragOverStatus(col.status);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOverStatus(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const sourceId = draggedId || e.dataTransfer.getData('text/plain');
                  if (sourceId) onUpdateStatus(sourceId, col.status);
                  setDraggedId(null);
                  setDragOverStatus(null);
                }}
                className={`flex min-h-[340px] flex-col gap-2.5 rounded-xl border p-3 transition-all ${
                  isDropTarget ? 'border-primary bg-primary/8 ring-2 ring-primary/40' : 'bg-muted/35'
                }`}
              >
                <header className="flex items-center justify-between">
                  <strong className="text-xs font-semibold tracking-wide uppercase">{col.label}</strong>
                  <Badge variant="secondary" className="h-5 px-1.5 font-mono text-[11px]">
                    {colTasks.length}
                  </Badge>
                </header>
                <div className="flex flex-1 flex-col gap-2">
                  {colTasks.length === 0 ? (
                    <div className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">
                      Drop tasks here
                    </div>
                  ) : (
                    colTasks.map((t) => (
                      <Card
                        key={t.id}
                        draggable
                        data-task-id={t.id}
                        onDragStart={(e) => {
                          setDraggedId(t.id);
                          e.dataTransfer.setData('text/plain', t.id);
                        }}
                        onDragEnd={() => {
                          setDraggedId(null);
                          setDragOverStatus(null);
                        }}
                        className="kanban-card cursor-grab gap-2 p-3 shadow-xs transition-all hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-sm"
                      >
                        <div className="flex items-center justify-between">
                          <span className={`rounded border px-1.5 py-0 font-mono text-[10px] font-bold ${PRIO_CLASSES[t.priority]}`}>
                            P{t.priority}
                          </span>
                          <Checkbox
                            data-toggle-task={t.id}
                            checked={t.status === 'done'}
                            onCheckedChange={() => handleCompleteToggle(t.id)}
                            aria-label={`Complete ${t.title}`}
                          />
                        </div>
                        <button
                          type="button"
                          data-open-task={t.id}
                          onClick={() => onOpenTask(t.id)}
                          className="text-left text-sm font-semibold hover:text-primary hover:underline"
                        >
                          {t.title}
                        </button>
                        {(t.dueDate || t.project) && (
                          <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                            {t.dueDate && <span className="font-mono tabular-nums">{t.dueDate}</span>}
                            {t.project && <span className="font-medium text-foreground/75">@{t.project}</span>}
                          </div>
                        )}
                      </Card>
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </>
    );
  }

  if (displayMode === 'timeline') {
    const hours = Array.from({ length: 17 }, (_, i) => i + 6); // 06:00..22:00
    const showGlobalUnscheduled =
      !searchQuery.trim() && !state.settings.focusMode && (view === 'today' || view === 'all');
    const inViewIds = new Set(tasks.map((t) => t.id));
    const unscheduled = showGlobalUnscheduled
      ? [
          ...tasks.filter((t) => t.timeBlockHour == null),
          ...state.tasks.filter(
            (t) => t.timeBlockHour == null && t.status !== 'done' && !isSnoozed(t) && !inViewIds.has(t.id)
          ),
        ]
      : tasks.filter((t) => t.timeBlockHour == null);
    const outOfRange = tasks.filter((t) => t.timeBlockHour != null && (t.timeBlockHour < 6 || t.timeBlockHour > 22));

    return (
      <>
        {softCapBanner}
        {bulkBar}
        <div className="timeline-layout grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
          <div className="divide-y overflow-hidden rounded-xl border bg-card">
            {hours.map((h) => {
              const slotTasks = tasks.filter((t) => t.timeBlockHour === h);
              const isDropHour = dragOverHour === h;
              return (
                <div
                  key={h}
                  data-drop-hour={h}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverHour !== h) setDragOverHour(h);
                  }}
                  onDragLeave={() => {
                    if (dragOverHour === h) setDragOverHour(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const sourceId = draggedId || e.dataTransfer.getData('text/plain');
                    if (sourceId) onSetTimeBlock(sourceId, h);
                    setDraggedId(null);
                    setDragOverHour(null);
                  }}
                  className={`flex items-center gap-3 px-3 py-2 transition-colors ${
                    isDropHour ? 'bg-primary/10 ring-2 ring-inset ring-primary/50' : ''
                  }`}
                >
                  <div className="w-12 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                    {String(h).padStart(2, '0')}:00
                  </div>
                  <div className="flex min-h-7 flex-1 flex-wrap items-center gap-1.5">
                    {slotTasks.length === 0 ? (
                      <span className="text-xs text-muted-foreground/60">Drop task to block</span>
                    ) : (
                      slotTasks.map((t) => (
                        <div
                          key={t.id}
                          draggable
                          data-task-id={t.id}
                          onDragStart={(e) => {
                            setDraggedId(t.id);
                            e.dataTransfer.setData('text/plain', t.id);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-md border bg-muted/60 px-2 py-1 text-xs"
                        >
                          <Checkbox
                            checked={t.status === 'done'}
                            onCheckedChange={() => handleCompleteToggle(t.id)}
                            aria-label={`Complete ${t.title}`}
                          />
                          <button
                            type="button"
                            onClick={() => onOpenTask(t.id)}
                            className="font-medium hover:text-primary hover:underline"
                          >
                            {t.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => onSetTimeBlock(t.id, null)}
                            className="rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
                            title="Remove time block"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
            {outOfRange.length > 0 && (
              <div className="flex items-center gap-3 bg-muted/25 px-3 py-2">
                <div className="w-12 shrink-0 font-mono text-[11px] text-muted-foreground">Other</div>
                <div className="flex flex-wrap gap-1.5">
                  {outOfRange.map((t) => (
                    <Badge key={t.id} variant="secondary" className="cursor-pointer gap-1" onClick={() => onOpenTask(t.id)}>
                      {String(t.timeBlockHour).padStart(2, '0')}:00 · {t.title}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>

          <aside
            data-drop-hour="none"
            onDragOver={(e) => {
              e.preventDefault();
              if (dragOverHour !== 'none') setDragOverHour('none');
            }}
            onDragLeave={() => {
              if (dragOverHour === 'none') setDragOverHour(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const sourceId = draggedId || e.dataTransfer.getData('text/plain');
              if (sourceId) onSetTimeBlock(sourceId, null);
              setDraggedId(null);
              setDragOverHour(null);
            }}
            className={`rounded-xl border p-3 transition-colors ${
              dragOverHour === 'none' ? 'border-primary bg-primary/8' : 'bg-muted/25'
            }`}
          >
            <h4 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Unscheduled ({unscheduled.length})
            </h4>
            {unscheduled.length === 0 ? (
              <div className="rounded-lg border border-dashed bg-card/50 p-4 text-center text-xs text-muted-foreground">
                No unscheduled tasks
              </div>
            ) : (
              <ul className="task-list divide-y rounded-lg border bg-card">{unscheduled.map(renderRow)}</ul>
            )}
          </aside>
        </div>
      </>
    );
  }

  if (tasks.length === 0) {
    if (searchQuery.trim()) {
      return (
        <>
          {softCapBanner}
          {bulkBar}
          <div className="rounded-xl border border-dashed py-12 text-center">
            <SearchX className="mx-auto mb-2 size-6 text-muted-foreground" />
            <p className="text-sm font-medium">No matches for “{searchQuery.trim()}”.</p>
            <p className="mt-1 text-xs text-muted-foreground">Try another keyword, #tag, or @project.</p>
            <Button type="button" size="sm" variant="outline" onClick={onClearSearch} className="mt-3">
              Clear search
            </Button>
          </div>
        </>
      );
    }

    const emptyCopy: Record<string, { title: string; sub: string; cta?: boolean }> = {
      today: {
        title: 'All clear for today — enjoy the momentum.',
        sub: 'Capture a new task above or press n when something comes to mind.',
        cta: true,
      },
      archive: {
        title: 'Your archive is empty.',
        sub: 'Completed tasks are logged here automatically so nothing is lost.',
      },
      someday: {
        title: 'Nothing parked in Someday / Maybe.',
        sub: 'Move low-urgency ideas here to keep Today calm and focused.',
      },
    };
    const info = emptyCopy[view] ?? {
      title: 'No tasks in this view.',
      sub: 'Press n or / to capture a task in under 3 seconds.',
      cta: true,
    };

    return (
      <>
        {softCapBanner}
        {bulkBar}
        <div className="rounded-xl border border-dashed py-12 text-center">
          <CheckCircle2 className="mx-auto mb-2 size-6 text-primary/80" />
          <p className="text-sm font-medium">{info.title}</p>
          <p className="mt-1 text-xs text-muted-foreground">{info.sub}</p>
          {info.cta && (
            <Button type="button" size="sm" variant="outline" onClick={onOpenQuickCapture} className="mt-3">
              <Plus className="size-3.5" /> Quick Capture
            </Button>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      {softCapBanner}
      {bulkBar}
      <ul className="task-list divide-y overflow-hidden rounded-xl border bg-card">{tasks.map(renderRow)}</ul>
    </>
  );
}
