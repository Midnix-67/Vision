export type Priority = 1 | 2 | 3 | 4;

export type TaskStatus = 'todo' | 'doing' | 'someday' | 'done';

export type ViewId = 'today' | 'upcoming' | 'all' | 'someday' | 'archive' | `filter:${string}` | `project:${string}` | `tag:${string}`;

export type DisplayMode = 'list' | 'board' | 'timeline';

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface RecurrenceRule {
  kind: 'daily' | 'weekday' | 'interval' | 'nth-weekday' | 'monthly';
  intervalDays?: number;
  nth?: number; // 1..4
  weekday?: number; // 0 (Sun) .. 6 (Sat)
  afterCompletion?: boolean;
  label: string;
}

export interface Task {
  id: string;
  title: string;
  notes: string;
  status: TaskStatus;
  priority: Priority;
  dueDate: string | null; // YYYY-MM-DD
  dueTime: string | null; // HH:MM
  timeBlockHour: number | null; // 6..22 for time-blocking
  tags: string[];
  project: string | null;
  subtasks: Subtask[];
  recurrence: RecurrenceRule | null;
  order: number;
  snoozedUntil: string | null; // ISO timestamp
  createdAt: string;
  completedAt: string | null;
}

export interface SavedFilter {
  id: string;
  name: string;
  query: string;
}

export interface FocusSession {
  id: string;
  taskId: string | null;
  taskTitle: string;
  minutes: number;
  kind: 'work' | 'break';
  completedAt: string; // ISO
}

export interface PomodoroConfig {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  dndDuringFocus: boolean;
  noiseKind: 'off' | 'white' | 'pink' | 'brown';
  noiseVolume: number; // 0..1
}

export interface WellnessConfig {
  eye202020Enabled: boolean;
  eyeIntervalMinutes: number;
  postureEnabled: boolean;
  postureIntervalMinutes: number;
  hydrationEnabled: boolean;
  hydrationIntervalMinutes: number;
}

export interface AppSettings {
  dailySoftCap: number;
  autoRescheduleOverdue: boolean;
  focusMode: boolean;
  notificationsEnabled: boolean;
  quietStartHour: number; // 0..23
  quietEndHour: number;
}

export interface AppState {
  version: 1;
  tasks: Task[];
  savedFilters: SavedFilter[];
  focusSessions: FocusSession[];
  pomodoro: PomodoroConfig;
  wellness: WellnessConfig;
  settings: AppSettings;
}
