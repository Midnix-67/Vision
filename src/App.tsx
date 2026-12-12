import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  CalendarDays,
  Clock,
  Filter,
  Focus,
  HelpCircle,
  Inbox,
  Layers,
  Plus,
  Search,
  Settings,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  BulkTagDialog,
  EyeBreakDialog,
  HelpDialog,
  QuickCaptureDialog,
  SavedFilterDialog,
  SettingsDialog,
} from './components/AppDialogs';
import { filterTasksForView } from './core/filters';
import { toLocalDateStr } from './core/recurrence';
import { TodoStore } from './core/store';
import { exportTasksToTodoTxt } from './core/todotxt';
import type { DisplayMode, Task, TaskStatus, ViewId } from './core/types';
import { noiseEngine } from './focus/noise';
import { formatMmSs, PomodoroTimer } from './focus/pomodoro';
import { downloadTextFile } from './lib/utils';
import { TaskDrawer } from './todo/TaskDrawer';
import { TaskViews } from './todo/TaskViews';
import { isQuietHours, NudgeScheduler, type NudgeEvent } from './wellness/nudges';
import { WidgetStrip } from './widgets/WidgetStrip';

const store = new TodoStore();
const nudges = new NudgeScheduler();

interface ToastMsg {
  id: number;
  text: string;
  canUndo: boolean;
}

export function App() {
  const [state, setState] = useState(() => store.getState());
  const [activeView, setActiveView] = useState<ViewId>('today');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [quickText, setQuickText] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [dark, setDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  // Dialogs & overlays
  const [qcOpen, setQcOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [eyeOpen, setEyeOpen] = useState(false);
  const [sfOpen, setSfOpen] = useState(false);
  const [btOpen, setBtOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [nudgeBanner, setNudgeBanner] = useState<NudgeEvent | null>(null);
  const [storageDismissed, setStorageDismissed] = useState(false);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const [miniOpen, setMiniOpen] = useState(false);
  const [miniPos, setMiniPos] = useState<{ x: number; y: number } | null>(null);

  const [, setTick] = useState(0);
  const [pomoRunning, setPomoRunning] = useState(false);
  const notifiedRef = useRef(new Set<string>());
  const pipRef = useRef<Window | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const pushToast = useCallback((text: string, canUndo = false) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, canUndo });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  const sendNotification = useCallback((title: string, body: string) => {
    const s = store.getState().settings;
    if (!s.notificationsEnabled || isQuietHours(s.quietStartHour, s.quietEndHour)) return;
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch {
        /* ignore */
      }
    }
  }, []);

  const triggerNudge = useCallback(
    (ev: NudgeEvent) => {
      noiseEngine.playChime(ev.kind === 'eye' ? 659.25 : 523.25);
      sendNotification(ev.title, ev.body);
      if (ev.requiresCountdown20s) {
        setEyeOpen(true);
      } else {
        setNudgeBanner(ev);
      }
    },
    [sendNotification]
  );

  const pomodoro = useMemo(
    () =>
      new PomodoroTimer(
        () => store.getState().pomodoro,
        (phase, minutes, taskId, taskTitle) => {
          noiseEngine.playChime(587.33);
          store.addFocusSession({
            taskId,
            taskTitle,
            minutes,
            kind: phase === 'work' ? 'work' : 'break',
            completedAt: new Date().toISOString(),
          });
          const msg = phase === 'work' ? 'Focus session complete — take a break!' : 'Break finished — ready to focus?';
          sendNotification('Pomodoro', msg);
          pushToast(msg, false);
          if (phase === 'work' && store.getState().wellness.eye202020Enabled) {
            triggerNudge(nudges.triggerNow('eye'));
          }
          setPomoRunning(false);
          setTick((t) => t + 1);
        }
      ),
    [pushToast, sendNotification, triggerNudge]
  );

  const syncNoise = useCallback(() => {
    const cfg = store.getState().pomodoro;
    const snap = pomodoro.getSnapshot();
    setPomoRunning(snap.running);
    if (snap.running && snap.phase === 'work' && cfg.noiseKind !== 'off') {
      noiseEngine.start(cfg.noiseKind, cfg.noiseVolume);
    } else {
      noiseEngine.stop();
    }
  }, [pomodoro]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    return store.subscribe((next) => setState({ ...next }));
  }, []);

  const pomoSnap = pomodoro.getSnapshot();
  useEffect(() => {
    document.title = pomoSnap.running ? `${formatMmSs(pomoSnap.remainingMs)} · Vision` : 'Vision — Tasks, Focus & Wellbeing';
    if (pipRef.current && !pipRef.current.closed) {
      const pc = pipRef.current.document.getElementById('pip-clock');
      const pt = pipRef.current.document.getElementById('pip-task');
      const pb = pipRef.current.document.getElementById('pip-toggle');
      if (pc) pc.textContent = formatMmSs(pomoSnap.remainingMs);
      if (pt) pt.textContent = pomoSnap.linkedTaskTitle;
      if (pb) pb.textContent = pomoSnap.running ? 'Pause' : 'Start';
    }
  }, [pomoSnap]);

  // Isolated 1s timer tick ONLY when Pomodoro is running; 15s check when idle
  useEffect(() => {
    const intervalMs = pomoRunning ? 1000 : 15_000;
    const id = window.setInterval(() => {
      if (pomoRunning) {
        const completed = pomodoro.tick();
        if (completed) syncNoise();
      }
      setTick((t) => t + 1);

      const s = store.getState();
      const snap = pomodoro.getSnapshot();
      const dndMuted = s.pomodoro.dndDuringFocus && snap.running && snap.phase === 'work';
      const ev = nudges.poll(s.wellness, dndMuted);
      if (ev) triggerNudge(ev);

      const now = new Date();
      const todayStr = toLocalDateStr(now);
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      for (const t of s.tasks) {
        if (t.status !== 'done' && t.dueDate === todayStr && t.dueTime === hhmm && !notifiedRef.current.has(t.id)) {
          notifiedRef.current.add(t.id);
          sendNotification('Task Reminder', t.title);
        }
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [pomoRunning, pomodoro, sendNotification, syncNoise, triggerNudge]);

  const todayStr = toLocalDateStr();
  const viewToShow: ViewId = state.settings.focusMode ? 'today' : activeView;
  const deferredSearch = useDeferredValue(searchQuery);
  const visibleTasks = useMemo(
    () => filterTasksForView(state.tasks, viewToShow, deferredSearch, state.savedFilters),
    [state.tasks, viewToShow, deferredSearch, state.savedFilters, todayStr]
  );

  const hasModalOpen =
    qcOpen || settingsOpen || eyeOpen || sfOpen || btOpen || helpOpen || selectedTaskId !== null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (e.ctrlKey && e.shiftKey && e.code === 'Space') {
        e.preventDefault();
        setQcOpen(true);
        return;
      }
      if (hasModalOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'n' || e.key === '/') {
        e.preventDefault();
        setQcOpen(true);
      } else if (e.key === '?') {
        e.preventDefault();
        setHelpOpen(true);
      } else if (e.key === 'f') {
        e.preventDefault();
        store.updateSettings({ focusMode: !store.getState().settings.focusMode });
      } else if (e.key === 'v') {
        e.preventDefault();
        const order: DisplayMode[] = ['list', 'board', 'timeline'];
        setDisplayMode((prev) => order[(order.indexOf(prev) + 1) % order.length]);
      } else if (e.key === 'j' || e.key === 'k') {
        e.preventDefault();
        if (visibleTasks.length === 0) return;
        const idx = focusedTaskId ? visibleTasks.findIndex((t) => t.id === focusedTaskId) : -1;
        const next = e.key === 'j' ? Math.min(visibleTasks.length - 1, idx + 1) : Math.max(0, idx - 1);
        setFocusedTaskId(visibleTasks[next].id);
      } else if (e.key === 'x' && focusedTaskId) {
        e.preventDefault();
        store.toggleTask(focusedTaskId);
        pushToast('Updated task status', true);
      } else if (e.key === 's' && focusedTaskId) {
        e.preventDefault();
        store.snoozeTask(focusedTaskId, 'tomorrow');
        pushToast('Snoozed to tomorrow', true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusedTaskId, hasModalOpen, pushToast, visibleTasks]);

  const openFloatingMini = async () => {
    const docPip = (
      window as unknown as {
        documentPictureInPicture?: { requestWindow: (opts: { width: number; height: number }) => Promise<Window> };
      }
    ).documentPictureInPicture;
    if (docPip) {
      try {
        const w = await docPip.requestWindow({ width: 260, height: 140 });
        pipRef.current = w;
        w.document.body.innerHTML = `
          <div style="font-family:system-ui,sans-serif;padding:14px;background:#1c1917;color:#fafaf9;height:100vh;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;">
            <div style="font-size:12px;opacity:.8;" id="pip-task"></div>
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <strong style="font-size:28px;font-variant-numeric:tabular-nums;" id="pip-clock"></strong>
              <button id="pip-toggle" style="padding:6px 12px;border-radius:6px;border:0;background:#c2410c;color:#fff;cursor:pointer;">Toggle</button>
            </div>
          </div>`;
        w.document.getElementById('pip-toggle')?.addEventListener('click', () => {
          pomodoro.toggle();
          syncNoise();
          setTick((t) => t + 1);
        });
        setTick((t) => t + 1);
        return;
      } catch {
        pipRef.current = null;
      }
    }
    setMiniOpen(true);
  };

  const downloadBackup = () => downloadTextFile('vision-backup-todo.txt', exportTasksToTodoTxt(store.getState().tasks));

  const projects = [...new Set(state.tasks.filter((t) => t.status !== 'done' && t.project).map((t) => t.project as string))].sort();
  const tags = [...new Set(state.tasks.filter((t) => t.status !== 'done').flatMap((t) => t.tags))].sort();
  const selectedTask = selectedTaskId ? state.tasks.find((t) => t.id === selectedTaskId) || null : null;

  const navItems: Array<{ id: ViewId; label: string; icon: typeof Sparkles }> = [
    { id: 'today', label: 'Today', icon: Sparkles },
    { id: 'upcoming', label: 'Upcoming', icon: CalendarDays },
    { id: 'all', label: 'All Active', icon: Layers },
    { id: 'someday', label: 'Someday / Maybe', icon: Inbox },
    { id: 'archive', label: 'Archive', icon: Archive },
  ];

  const viewTitle = (() => {
    if (viewToShow === 'today') return state.settings.focusMode ? 'Focus Mode — Today' : 'Today';
    if (viewToShow === 'upcoming') return 'Upcoming (7 Days)';
    if (viewToShow === 'all') return 'All Active Tasks';
    if (viewToShow === 'someday') return 'Someday / Maybe';
    if (viewToShow === 'archive') return 'Completed Archive';
    if (viewToShow.startsWith('filter:')) {
      const f = state.savedFilters.find((x) => `filter:${x.id}` === viewToShow);
      return f ? `Filter: ${f.name} (${f.query})` : 'Filter';
    }
    if (viewToShow.startsWith('project:')) return `@${viewToShow.slice('project:'.length)}`;
    if (viewToShow.startsWith('tag:')) return `#${viewToShow.slice('tag:'.length)}`;
    return 'Tasks';
  })();

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Slim Topbar */}
      <header className="sticky top-0 z-30 border-b bg-card/85 px-4 py-2.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <svg
              width="28"
              height="28"
              viewBox="0 0 64 64"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <path
                d="M 14.5 22 A 21.5 21.5 0 1 0 51.5 39.5"
                stroke="currentColor"
                strokeOpacity="0.82"
                strokeWidth="4.4"
                strokeLinecap="round"
              />
              <circle cx="52.5" cy="31.5" r="3.4" fill="#E07A48" />
              <path d="M 17 16.5 L 27.5 16.5 L 35.8 42.5 L 29.8 46 Z" fill="#C85A32" />
              <path d="M 29.8 46 L 52.5 11.5 L 41.5 11.5 L 26.8 36.8 Z" fill="#E07A48" />
              <path d="M 26.8 36.8 L 32 27.2 L 35.8 42.5 L 29.8 46 Z" fill="#9E3E1C" />
            </svg>
            <strong className="text-[15px] font-semibold tracking-tight">Vision</strong>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                id="global-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    if (searchQuery) setSearchQuery('');
                    else e.currentTarget.blur();
                  }
                }}
                placeholder="Search (#tag -#tag @proj p1 has:notes) · Ctrl+K"
                aria-label="Search tasks"
                className="h-8 w-56 pl-8 text-xs sm:w-72"
              />
            </div>

            <Button
              id="btn-focus-mode"
              type="button"
              size="sm"
              variant={state.settings.focusMode ? 'default' : 'outline'}
              onClick={() => store.updateSettings({ focusMode: !state.settings.focusMode })}
              title="Shortcut: f"
              className="h-8 text-xs"
            >
              <Focus className="size-3.5" />
              Focus Mode
            </Button>

            <Tabs value={displayMode} onValueChange={(v) => setDisplayMode(v as DisplayMode)}>
              <TabsList className="h-8">
                <TabsTrigger value="list" className="h-6.5 px-2.5 text-xs">
                  List
                </TabsTrigger>
                <TabsTrigger value="board" className="h-6.5 px-2.5 text-xs">
                  Board
                </TabsTrigger>
                <TabsTrigger value="timeline" className="h-6.5 px-2.5 text-xs">
                  Time-Block
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <Button id="btn-open-settings" type="button" size="sm" variant="outline" onClick={() => setSettingsOpen(true)} className="h-8 text-xs">
              <Settings className="size-3.5" />
              Settings
            </Button>
            <Button id="btn-open-help" type="button" size="icon-sm" variant="ghost" onClick={() => setHelpOpen(true)} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">
              <HelpCircle className="size-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Storage Warning & Wellness Nudge Banners */}
      {store.storageWarning && !storageDismissed && (
        <div id="storage-alert" className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs">
          <span>{store.storageWarning}</span>
          <div className="flex items-center gap-1.5">
            <Button type="button" size="xs" variant="outline" onClick={downloadBackup}>
              Download backup
            </Button>
            <Button type="button" size="xs" variant="ghost" onClick={() => setStorageDismissed(true)}>
              Dismiss
            </Button>
          </div>
        </div>
      )}
      {nudgeBanner && (
        <div
          id="nudge-banner"
          role="status"
          className="flex items-center justify-between border-b border-primary/40 bg-primary/10 px-4 py-2 text-xs animate-fade-up"
        >
          <span>
            <strong>{nudgeBanner.title}:</strong> {nudgeBanner.body}
          </span>
          <Button id="nudge-dismiss" type="button" size="xs" variant="outline" onClick={() => setNudgeBanner(null)}>
            Dismiss
          </Button>
        </div>
      )}

      {/* Command Capture & Daily Pulse */}
      {!state.settings.focusMode && (
        <div className="mx-auto max-w-[1400px] px-4 pt-4">
          <WidgetStrip
            state={state}
            pomo={pomoSnap}
            nextNudge={nudges.nextDueInMs(state.wellness)}
            quickText={quickText}
            onQuickTextChange={setQuickText}
            onQuickSubmit={(raw) => {
              const created = store.addQuickTasks(
                raw,
                activeView === 'someday' ? null : todayStr,
                activeView === 'someday' ? 'someday' : 'todo'
              );
              if (created.length > 1) pushToast(`Added ${created.length} tasks`, false);
            }}
            onRescheduleOverdue={() => {
              const n = store.autoRescheduleOverdue(true);
              if (n > 0) pushToast(`Moved ${n} overdue task${n === 1 ? '' : 's'} to Today`, true);
            }}
            onPomoToggle={() => {
              pomodoro.toggle();
              syncNoise();
              setTick((t) => t + 1);
            }}
            onPomoSkip={() => {
              pomodoro.skip();
              syncNoise();
              setTick((t) => t + 1);
            }}
            onPomoReset={() => {
              pomodoro.reset();
              syncNoise();
              setTick((t) => t + 1);
            }}
            onOpenFloat={() => void openFloatingMini()}
          />
        </div>
      )}

      {/* Mobile Horizontal View Pills (< 1024px) */}
      {!state.settings.focusMode && (
        <div className="mx-auto flex max-w-[1400px] items-center gap-1.5 overflow-x-auto px-4 pt-3 lg:hidden">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveView(id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                activeView === id
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'bg-card text-foreground/80 hover:bg-accent'
              }`}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Workspace */}
      <main className="mx-auto flex max-w-[1400px] flex-col gap-6 px-4 py-4 lg:flex-row lg:items-start">
        {/* Borderless Left Rail (Desktop) */}
        {!state.settings.focusMode && (
          <aside
            id="sidebar"
            aria-label="Views and organization"
            className="hidden w-52 shrink-0 space-y-5 pt-1 lg:block"
          >
            <nav className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Views
              </div>
              {navItems.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  data-view={id}
                  onClick={() => setActiveView(id)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                    activeView === id
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-foreground/80 hover:bg-accent/70'
                  }`}
                >
                  <Icon className="size-3.5" />
                  {label}
                </button>
              ))}
            </nav>

            <div className="space-y-1">
              <div className="flex items-center justify-between px-2.5">
                <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  Saved Filters
                </span>
                <Button id="btn-add-filter" type="button" variant="ghost" size="icon-xs" onClick={() => setSfOpen(true)}>
                  <Plus className="size-3.5" />
                </Button>
              </div>
              {state.savedFilters.map((f) => (
                <div key={f.id} className="nav-filter-row flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveView(`filter:${f.id}`)}
                    className={`flex flex-1 items-center gap-1.5 truncate rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                      activeView === `filter:${f.id}`
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-foreground/80 hover:bg-accent/70'
                    }`}
                  >
                    <Filter className="size-3 shrink-0" />
                    <span className="truncate">{f.name}</span>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => {
                      if (activeView === `filter:${f.id}`) setActiveView('today');
                      store.deleteSavedFilter(f.id);
                    }}
                  >
                    <X className="size-3" />
                  </Button>
                </div>
              ))}
            </div>

            <div className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Projects
              </div>
              {projects.length === 0 ? (
                <div className="px-2.5 text-xs text-muted-foreground">None yet (@Project)</div>
              ) : (
                projects.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setActiveView(`project:${p}`)}
                    className={`w-full truncate rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                      activeView === `project:${p}`
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-foreground/80 hover:bg-accent/70'
                    }`}
                  >
                    @{p}
                  </button>
                ))
              )}
            </div>

            <div className="space-y-1.5">
              <div className="px-2.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Tags
              </div>
              <div className="flex flex-wrap gap-1 px-2">
                {tags.length === 0 ? (
                  <span className="text-xs text-muted-foreground">None yet (#tag)</span>
                ) : (
                  tags.map((tag) => (
                    <Badge
                      key={tag}
                      variant={activeView === `tag:${tag}` ? 'default' : 'secondary'}
                      className="cursor-pointer text-[11px]"
                      onClick={() => setActiveView(`tag:${tag}`)}
                    >
                      #{tag}
                    </Badge>
                  ))
                )}
              </div>
            </div>
          </aside>
        )}

        {/* Primary Task Canvas */}
        <section className="min-w-0 flex-1">
          <div className="mb-3 flex items-baseline justify-between px-1">
            <h2 id="view-heading" className="text-xl font-semibold tracking-tight">
              {viewTitle}
            </h2>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {visibleTasks.length} task{visibleTasks.length === 1 ? '' : 's'}
            </span>
          </div>

          <TaskViews
            tasks={visibleTasks}
            state={state}
            view={viewToShow}
            displayMode={displayMode}
            searchQuery={searchQuery}
            selectedIds={selectedIds}
            focusedTaskId={focusedTaskId}
            onToggleTask={(id) => {
              const wasDone = store.getState().tasks.find((t) => t.id === id)?.status === 'done';
              store.toggleTask(id);
              pushToast(wasDone ? 'Task reopened' : 'Task completed', true);
            }}
            onToggleBulkSelect={(id) => {
              setSelectedIds((prev) => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              });
            }}
            onOpenTask={(id) => {
              setSelectedTaskId(id);
              setFocusedTaskId(id);
            }}
            onFocusTask={(task: Task) => {
              pomodoro.linkTask(task.id, task.title);
              pomodoro.setPhase('work');
              pomodoro.start();
              syncNoise();
              setTick((t) => t + 1);
              pushToast(`Focusing on “${task.title}”`, false);
            }}
            onSnoozeTomorrow={(id) => {
              store.snoozeTask(id, 'tomorrow');
              pushToast('Snoozed to tomorrow', true);
            }}
            onUpdateStatus={(id, status: TaskStatus) => store.updateTask(id, { status })}
            onSetTimeBlock={(id, hour) => {
              if (hour === null || viewToShow !== 'today') {
                store.updateTask(id, { timeBlockHour: hour });
                return;
              }
              const target = store.getState().tasks.find((t) => t.id === id);
              store.updateTask(id, {
                timeBlockHour: hour,
                dueDate: target && (!target.dueDate || target.dueDate > todayStr) ? todayStr : target?.dueDate ?? todayStr,
                status: target?.status === 'someday' ? 'todo' : target?.status ?? 'todo',
              });
            }}
            onReorderTask={(a, b) => store.reorderTask(a, b)}
            onBulkAction={(act) => {
              const ids = Array.from(selectedIds);
              if (act === 'clear') {
                setSelectedIds(new Set());
                return;
              }
              if (act === 'tag') {
                setBtOpen(true);
                return;
              }
              setSelectedIds(new Set());
              if (act === 'complete') {
                store.bulkAction(ids, { type: 'complete' });
                pushToast(`Completed ${ids.length} task(s)`, true);
              } else if (act === 'delete') {
                store.bulkAction(ids, { type: 'delete' });
                pushToast(`Deleted ${ids.length} task(s)`, true);
              } else if (act === 'someday') {
                store.bulkAction(ids, { type: 'move', status: 'someday' });
                pushToast(`Moved ${ids.length} task(s) to Someday`, true);
              } else if (act === 'todo') {
                store.bulkAction(ids, { type: 'move', status: 'todo' });
                pushToast(`Moved ${ids.length} task(s) to To Do`, true);
              }
            }}
            onClearSearch={() => setSearchQuery('')}
            onOpenQuickCapture={() => setQcOpen(true)}
          />
        </section>
      </main>

      {/* Slide-over Task Drawer */}
      <TaskDrawer
        task={selectedTask}
        onUpdate={(id, patch) => store.updateTask(id, patch)}
        onToggleDone={(id) => {
          const wasDone = store.getState().tasks.find((t) => t.id === id)?.status === 'done';
          store.toggleTask(id);
          pushToast(wasDone ? 'Task reopened' : 'Task completed', true);
        }}
        onSnooze={(id, kind) => {
          store.snoozeTask(id, kind);
          pushToast(`Snoozed (${kind})`, true);
        }}
        onDelete={(id) => {
          store.deleteTask(id);
          pushToast('Task deleted', true);
        }}
        onClose={() => setSelectedTaskId(null)}
      />

      {/* Aria-live Undo Toast */}
      <div aria-live="polite" className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2">
        {toast && (
          <div
            id="toast-bar"
            className="pointer-events-auto flex items-center gap-3 rounded-full border bg-foreground px-4 py-2 text-xs font-medium text-background shadow-lg animate-fade-up"
          >
            <span>{toast.text}</span>
            {toast.canUndo && store.canUndo() && (
              <button
                id="toast-undo"
                type="button"
                onClick={() => {
                  store.undo();
                  setToast(null);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
              >
                <Undo2 className="size-3" /> Undo
              </button>
            )}
          </div>
        )}
      </div>

      {/* Draggable Floating Mini Timer Fallback */}
      {miniOpen && (
        <div
          id="floating-mini"
          style={miniPos ? { left: miniPos.x, top: miniPos.y, right: 'auto', bottom: 'auto' } : undefined}
          className="fixed right-4 bottom-4 z-40 w-56 rounded-xl border border-primary/50 bg-card shadow-xl"
        >
          <div
            onMouseDown={(e) => {
              const startX = e.clientX;
              const startY = e.clientY;
              const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
              const ox = startX - rect.left;
              const oy = startY - rect.top;
              const move = (mv: MouseEvent) =>
                setMiniPos({ x: Math.max(8, mv.clientX - ox), y: Math.max(8, mv.clientY - oy) });
              const up = () => {
                window.removeEventListener('mousemove', move);
                window.removeEventListener('mouseup', up);
              };
              window.addEventListener('mousemove', move);
              window.addEventListener('mouseup', up);
            }}
            className="flex cursor-move items-center justify-between border-b bg-muted/50 px-3 py-1.5 text-xs font-semibold"
          >
            <span className="flex items-center gap-1.5">
              <Clock className="size-3 text-primary" /> Mini Focus
            </span>
            <Button id="floating-close" type="button" variant="ghost" size="icon-xs" onClick={() => setMiniOpen(false)}>
              <X className="size-3" />
            </Button>
          </div>
          <div className="flex items-center justify-between p-3">
            <strong id="floating-clock" className="font-mono text-xl font-bold tabular-nums">
              {formatMmSs(pomoSnap.remainingMs)}
            </strong>
            <Button
              id="floating-toggle"
              type="button"
              size="xs"
              onClick={() => {
                pomodoro.toggle();
                syncNoise();
                setTick((t) => t + 1);
              }}
            >
              {pomoSnap.running ? 'Pause' : 'Start'}
            </Button>
          </div>
        </div>
      )}

      {/* Modals */}
      <QuickCaptureDialog
        open={qcOpen}
        onOpenChange={setQcOpen}
        onSubmit={(raw) => {
          const created = store.addQuickTasks(
            raw,
            activeView === 'someday' ? null : todayStr,
            activeView === 'someday' ? 'someday' : 'todo'
          );
          if (created.length > 0) pushToast(`Added ${created.length} task${created.length === 1 ? '' : 's'}`, false);
        }}
      />
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        state={state}
        pomo={pomoSnap}
        dark={dark}
        onToggleDark={setDark}
        exportTodoTxt={settingsOpen ? exportTasksToTodoTxt(state.tasks) : ''}
        onUpdatePomodoro={(patch) => {
          store.updatePomodoro(patch);
          const snap = pomodoro.getSnapshot();
          if (
            !snap.running &&
            ((snap.phase === 'work' && patch.workMinutes !== undefined) ||
              (snap.phase === 'shortBreak' && patch.shortBreakMinutes !== undefined) ||
              (snap.phase === 'longBreak' && patch.longBreakMinutes !== undefined))
          ) {
            pomodoro.reset();
          }
          syncNoise();
        }}
        onUpdateWellness={(patch) => store.updateWellness(patch)}
        onUpdateSettings={(patch) => store.updateSettings(patch)}
        onTestNudge={(kind) => {
          setSettingsOpen(false);
          triggerNudge(nudges.triggerNow(kind));
        }}
        onImportTodoTxt={(raw) => {
          const n = store.importTodoTxt(raw);
          if (n > 0) pushToast(`Imported ${n} task${n === 1 ? '' : 's'}`, false);
        }}
      />
      <EyeBreakDialog open={eyeOpen} onOpenChange={setEyeOpen} onFinishChime={() => noiseEngine.playChime(783.99)} />
      <SavedFilterDialog
        open={sfOpen}
        onOpenChange={setSfOpen}
        defaultQuery={searchQuery}
        onSave={(name, query) => {
          store.addSavedFilter(name, query);
          pushToast(`Saved filter “${name}”`, false);
        }}
      />
      <BulkTagDialog
        open={btOpen}
        onOpenChange={setBtOpen}
        onApply={(tag) => {
          const ids = Array.from(selectedIds);
          setSelectedIds(new Set());
          store.bulkAction(ids, { type: 'tag', tag });
          pushToast(`Tagged ${ids.length} task(s) with #${tag}`, true);
        }}
      />
      <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </div>
  );
}
