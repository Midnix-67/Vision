import { parseQuickAdd, splitPastedTasks } from './nl-parser';
import { addDays, computeNextDueDate, toLocalDateStr } from './recurrence';
import { importTasksFromTodoTxt } from './todotxt';
import type {
  AppSettings,
  AppState,
  FocusSession,
  PomodoroConfig,
  Task,
  TaskStatus,
  WellnessConfig,
} from './types';

const STORAGE_KEY = 'vision_todo_v1';

export function uid(): string {
  return crypto.randomUUID();
}

export function createDefaultState(todayStr: string = toLocalDateStr()): AppState {
  const nowIso = new Date().toISOString();
  return {
    version: 1,
    tasks: [
      {
        id: uid(),
        title: 'Plan top 3 priorities for today',
        notes: 'Use **Focus Mode** (`f`) or tap a task to edit subtasks & Markdown notes.',
        status: 'doing',
        priority: 1,
        dueDate: todayStr,
        dueTime: '09:30',
        timeBlockHour: 9,
        tags: ['planning'],
        project: 'Inbox',
        subtasks: [
          { id: uid(), title: 'Pick P1 task', done: true },
          { id: uid(), title: 'Start a 25m Pomodoro block', done: false },
        ],
        recurrence: null,
        order: 1,
        snoozedUntil: null,
        createdAt: nowIso,
        completedAt: null,
      },
      {
        id: uid(),
        title: 'Stretch & 20-20-20 eye break check',
        notes: 'Look 20ft away for 20 seconds every 20 minutes.',
        status: 'todo',
        priority: 2,
        dueDate: todayStr,
        dueTime: null,
        timeBlockHour: 11,
        tags: ['health'],
        project: 'Wellbeing',
        subtasks: [],
        recurrence: { kind: 'weekday', label: 'every weekday' },
        order: 2,
        snoozedUntil: null,
        createdAt: nowIso,
        completedAt: null,
      },
      {
        id: uid(),
        title: 'Explore keyboard shortcuts (?) & Kanban board',
        notes: 'Try `n` for quick-add, `v` to switch List/Board/Timeline.',
        status: 'someday',
        priority: 3,
        dueDate: null,
        dueTime: null,
        timeBlockHour: null,
        tags: ['tips'],
        project: 'Inbox',
        subtasks: [],
        recurrence: null,
        order: 3,
        snoozedUntil: null,
        createdAt: nowIso,
        completedAt: null,
      },
    ],
    savedFilters: [
      { id: 'f-p1', name: 'High Priority (P1–P2)', query: 'p1' },
      { id: 'f-week', name: 'Due This Week', query: 'due:week' },
    ],
    focusSessions: [],
    pomodoro: {
      workMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      dndDuringFocus: true,
      noiseKind: 'off',
      noiseVolume: 0.25,
    },
    wellness: {
      eye202020Enabled: true,
      eyeIntervalMinutes: 20,
      postureEnabled: true,
      postureIntervalMinutes: 45,
      hydrationEnabled: true,
      hydrationIntervalMinutes: 60,
    },
    settings: {
      dailySoftCap: 6,
      autoRescheduleOverdue: false,
      focusMode: false,
      notificationsEnabled: false,
      quietStartHour: 22,
      quietEndHour: 7,
    },
  };
}

export class TodoStore {
  private state: AppState;
  private listeners = new Set<(state: AppState) => void>();
  private undoStack: Task[][] = [];
  public storageWarning: string | null = null;

  constructor(initial?: AppState) {
    this.state = initial ?? this.load();
    if (this.state.settings.autoRescheduleOverdue) {
      this.autoRescheduleOverdue(false);
    }
  }

  private load(): AppState {
    if (typeof localStorage === 'undefined') return createDefaultState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw) as Partial<AppState>;
      if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.tasks)) {
        return createDefaultState();
      }
      const def = createDefaultState();
      return {
        ...def,
        ...parsed,
        pomodoro: { ...def.pomodoro, ...(parsed.pomodoro || {}) },
        wellness: { ...def.wellness, ...(parsed.wellness || {}) },
        settings: { ...def.settings, ...(parsed.settings || {}) },
      };
    } catch {
      this.storageWarning = 'Stored data was unreadable; started fresh safely.';
      return createDefaultState();
    }
  }

  private save(): void {
    this.state = {
      ...this.state,
      tasks: [...this.state.tasks],
      savedFilters: [...this.state.savedFilters],
      focusSessions: [...this.state.focusSessions],
    };
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
        this.storageWarning = null;
      } catch {
        this.storageWarning = 'Storage quota reached; changes kept in memory.';
      }
    }
    for (const fn of this.listeners) fn(this.state);
  }

  subscribe(fn: (state: AppState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private snapshotUndo(): void {
    this.undoStack.push(this.state.tasks.map((t) => ({ ...t, tags: [...t.tags], subtasks: t.subtasks.map((s) => ({ ...s })) })));
    if (this.undoStack.length > 10) this.undoStack.shift();
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.state.tasks = prev;
    this.save();
    return true;
  }

  getState(): AppState {
    return this.state;
  }

  addQuickTasks(
    rawInput: string,
    defaultDueDate: string | null = toLocalDateStr(),
    defaultStatus: TaskStatus = 'todo'
  ): Task[] {
    const lines = splitPastedTasks(rawInput);
    const created: Task[] = [];
    let maxOrder = this.state.tasks.reduce((m, t) => Math.max(m, t.order), 0);

    for (const line of lines) {
      const parsed = parseQuickAdd(line);
      maxOrder += 1;
      const task: Task = {
        id: uid(),
        title: parsed.title,
        notes: '',
        status: parsed.dueDate ? 'todo' : defaultStatus,
        priority: parsed.priority,
        dueDate: parsed.dueDate ?? defaultDueDate,
        dueTime: parsed.dueTime,
        timeBlockHour: parsed.dueTime ? Number(parsed.dueTime.split(':')[0]) : null,
        tags: parsed.tags,
        project: parsed.project,
        subtasks: [],
        recurrence: parsed.recurrence,
        order: maxOrder,
        snoozedUntil: null,
        createdAt: new Date().toISOString(),
        completedAt: null,
      };
      this.state.tasks.unshift(task);
      created.push(task);
    }
    if (created.length > 0) this.save();
    return created;
  }

  updateTask(id: string, patch: Partial<Task>): void {
    const idx = this.state.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return;
    this.state.tasks[idx] = { ...this.state.tasks[idx], ...patch };
    this.save();
  }

  toggleTask(id: string, todayStr: string = toLocalDateStr(), captureUndo = true): void {
    const task = this.state.tasks.find((t) => t.id === id);
    if (!task) return;
    if (captureUndo) this.snapshotUndo();

    if (task.status === 'done') {
      task.status = 'todo';
      task.completedAt = null;
      this.save();
      return;
    }

    task.status = 'done';
    task.completedAt = new Date().toISOString();

    if (task.recurrence) {
      const nextDue = computeNextDueDate(task.recurrence, task.dueDate, todayStr);
      const maxOrder = this.state.tasks.reduce((m, t) => Math.max(m, t.order), 0);
      this.state.tasks.unshift({
        ...task,
        id: uid(),
        status: 'todo',
        dueDate: nextDue,
        snoozedUntil: null,
        completedAt: null,
        createdAt: new Date().toISOString(),
        order: maxOrder + 1,
        subtasks: task.subtasks.map((s) => ({ ...s, id: uid(), done: false })),
      });
    }
    this.save();
  }

  snoozeTask(id: string, kind: '1h' | 'tomorrow' | 'nextWeek', now: Date = new Date()): void {
    const task = this.state.tasks.find((t) => t.id === id);
    if (!task) return;
    this.snapshotUndo();
    const todayStr = toLocalDateStr(now);
    if (kind === '1h') {
      task.snoozedUntil = new Date(now.getTime() + 3600_000).toISOString();
    } else if (kind === 'tomorrow') {
      task.dueDate = addDays(todayStr, 1);
      task.snoozedUntil = null;
    } else {
      task.dueDate = addDays(todayStr, 7);
      task.snoozedUntil = null;
    }
    this.save();
  }

  autoRescheduleOverdue(notify = true, todayStr: string = toLocalDateStr()): number {
    let count = 0;
    const prev = notify ? this.state.tasks.map((t) => ({ ...t, tags: [...t.tags], subtasks: t.subtasks.map((s) => ({ ...s })) })) : null;
    for (const t of this.state.tasks) {
      if (t.status !== 'done' && t.status !== 'someday' && t.dueDate && t.dueDate < todayStr) {
        t.dueDate = todayStr;
        count++;
      }
    }
    if (count > 0 && notify) {
      if (prev) {
        this.undoStack.push(prev);
        if (this.undoStack.length > 10) this.undoStack.shift();
      }
      this.save();
    }
    return count;
  }

  deleteTask(id: string): void {
    this.snapshotUndo();
    this.state.tasks = this.state.tasks.filter((t) => t.id !== id);
    this.save();
  }

  reorderTask(draggedId: string, targetId: string): void {
    if (draggedId === targetId) return;
    const dragged = this.state.tasks.find((t) => t.id === draggedId);
    const target = this.state.tasks.find((t) => t.id === targetId);
    if (!dragged || !target) return;
    const tempOrder = dragged.order;
    dragged.order = target.order;
    target.order = tempOrder;
    this.save();
  }

  bulkAction(
    ids: string[],
    action: { type: 'complete' | 'delete' } | { type: 'move'; status: TaskStatus } | { type: 'tag'; tag: string }
  ): void {
    if (ids.length === 0) return;
    this.snapshotUndo();
    const set = new Set(ids);
    if (action.type === 'delete') {
      this.state.tasks = this.state.tasks.filter((t) => !set.has(t.id));
      this.save();
      return;
    }
    if (action.type === 'complete') {
      for (const id of ids) {
        const t = this.state.tasks.find((x) => x.id === id);
        if (t && t.status !== 'done') this.toggleTask(id, toLocalDateStr(), false);
      }
      return;
    }
    for (const t of this.state.tasks) {
      if (!set.has(t.id)) continue;
      if (action.type === 'move') t.status = action.status;
      if (action.type === 'tag') {
        const clean = action.tag.replace(/^#/, '').toLowerCase().trim();
        if (clean && !t.tags.includes(clean)) t.tags.push(clean);
      }
    }
    this.save();
  }

  addSavedFilter(name: string, query: string): void {
    this.state.savedFilters.push({ id: uid(), name: name.trim(), query: query.trim() });
    this.save();
  }

  deleteSavedFilter(id: string): void {
    this.state.savedFilters = this.state.savedFilters.filter((f) => f.id !== id);
    this.save();
  }

  addFocusSession(session: Omit<FocusSession, 'id'>): void {
    this.state.focusSessions.unshift({ id: uid(), ...session });
    this.save();
  }

  updatePomodoro(patch: Partial<PomodoroConfig>): void {
    this.state.pomodoro = { ...this.state.pomodoro, ...patch };
    this.save();
  }

  updateWellness(patch: Partial<WellnessConfig>): void {
    this.state.wellness = { ...this.state.wellness, ...patch };
    this.save();
  }

  updateSettings(patch: Partial<AppSettings>): void {
    this.state.settings = { ...this.state.settings, ...patch };
    this.save();
  }

  importTodoTxt(raw: string): number {
    const parsed = importTasksFromTodoTxt(raw);
    let maxOrder = this.state.tasks.reduce((m, t) => Math.max(m, t.order), 0);
    for (const item of parsed) {
      maxOrder += 1;
      this.state.tasks.unshift({ ...item, id: uid(), order: maxOrder });
    }
    if (parsed.length > 0) this.save();
    return parsed.length;
  }
}
