import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarClock,
  Coffee,
  Download,
  Eye,
  FileText,
  Keyboard,
  Moon,
  Repeat,
  Settings,
  Sparkles,
  Sun,
  Timer,
  Upload,
  Volume2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { parseQuickAdd, splitPastedTasks, type ParsedQuickAdd } from '../core/nl-parser';
import type { AppSettings, AppState, PomodoroConfig, Priority, WellnessConfig } from '../core/types';
import type { NoiseKind } from '../focus/noise';
import { computeFocusStats, formatMmSs, type PomodoroSnapshot } from '../focus/pomodoro';
import { downloadTextFile } from '../lib/utils';
import type { NudgeKind } from '../wellness/nudges';

const PRIO_BADGE: Record<Priority, string> = {
  1: 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300',
  2: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  3: 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  4: 'border-border bg-muted text-muted-foreground',
};

export function ParsedTaskChips({
  parsed,
  count = 1,
  showTitle = false,
  className = '',
}: {
  parsed: ParsedQuickAdd;
  count?: number;
  showTitle?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-1.5 text-xs ${className}`}>
      {count > 1 && (
        <Badge variant="default" className="h-5 px-1.5 font-mono text-[11px]">
          {count} tasks
        </Badge>
      )}
      {showTitle ? (
        <span className="text-[11px] font-medium text-foreground/80">“{parsed.title}”</span>
      ) : (
        <span className="text-[11px] text-muted-foreground">Parsed:</span>
      )}
      {parsed.priority < 4 && (
        <span className={`rounded border px-1.5 py-0 text-[10px] font-bold ${PRIO_BADGE[parsed.priority]}`}>
          P{parsed.priority}
        </span>
      )}
      {parsed.dueDate && (
        <Badge variant="secondary" className="h-5 gap-1 px-1.5 text-[11px] font-normal">
          <CalendarClock className="size-3" />
          {parsed.dueDate}
          {parsed.dueTime ? ` ${parsed.dueTime}` : ''}
        </Badge>
      )}
      {parsed.recurrence && (
        <Badge variant="secondary" className="h-5 gap-1 px-1.5 text-[11px] font-normal">
          <Repeat className="size-3" />
          {parsed.recurrence.label}
        </Badge>
      )}
      {parsed.project && (
        <Badge variant="outline" className="h-5 px-1.5 text-[11px] font-normal">
          @{parsed.project}
        </Badge>
      )}
      {parsed.tags.map((tag) => (
        <Badge key={tag} variant="secondary" className="h-5 px-1.5 text-[11px] font-normal">
          #{tag}
        </Badge>
      ))}
    </div>
  );
}

function NumericField({
  id,
  value,
  min,
  max,
  onCommit,
  className,
}: {
  id?: string;
  value: number;
  min: number;
  max: number;
  onCommit: (val: number) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    setDraft(String(clamped));
    onCommit(clamped);
  };

  return (
    <Input
      id={id}
      type="number"
      min={min}
      max={max}
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        const parsed = parseInt(e.target.value, 10);
        if (!Number.isNaN(parsed) && parsed >= min && parsed <= max) onCommit(parsed);
      }}
      onBlur={() => commit(draft)}
      className={className}
    />
  );
}

export function QuickCaptureDialog({
  open,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSubmit: (raw: string) => void;
}) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const parsedLines = useMemo(() => splitPastedTasks(text), [text]);
  const preview = useMemo(
    () => (parsedLines[0] ? parseQuickAdd(parsedLines[0]) : null),
    [parsedLines]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setErr('Enter at least one task before submitting.');
      return;
    }
    setErr(null);
    onSubmit(text);
    setText('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent id="quick-capture-dialog" className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            Quick Capture
          </DialogTitle>
          <DialogDescription>
            Natural language supported:{' '}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
              Call mom tomorrow 5pm #work @Calls p1 every weekday
            </code>
          </DialogDescription>
        </DialogHeader>
        <form id="quick-capture-form" onSubmit={handleSubmit} className="space-y-3">
          <Textarea
            id="quick-capture-input"
            rows={4}
            autoFocus
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (err) setErr(null);
            }}
            placeholder="Type one task or paste a multi-line list..."
          />
          {preview && <ParsedTaskChips parsed={preview} count={parsedLines.length} />}
          {err && <p className="text-xs text-destructive">{err}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Add Task(s)</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SettingsDialog({
  open,
  onOpenChange,
  state,
  pomo,
  dark,
  onToggleDark,
  exportTodoTxt,
  onUpdatePomodoro,
  onUpdateWellness,
  onUpdateSettings,
  onTestNudge,
  onImportTodoTxt,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  state: AppState;
  pomo: PomodoroSnapshot;
  dark: boolean;
  onToggleDark: (v: boolean) => void;
  exportTodoTxt: string;
  onUpdatePomodoro: (patch: Partial<PomodoroConfig>) => void;
  onUpdateWellness: (patch: Partial<WellnessConfig>) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onTestNudge: (kind: NudgeKind) => void;
  onImportTodoTxt: (raw: string) => void;
}) {
  const stats = useMemo(
    () => (open ? computeFocusStats(state.focusSessions) : { todayMinutes: 0, weekMinutes: 0, todaySessions: 0 }),
    [open, state.focusSessions]
  );
  const [notifDeniedMsg, setNotifDeniedMsg] = useState<string | null>(null);
  const [todoText, setTodoText] = useState(exportTodoTxt);

  useEffect(() => {
    if (open) setTodoText(exportTodoTxt);
  }, [open, exportTodoTxt]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent id="settings-dialog" className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings className="size-4 text-primary" />
            Settings
          </DialogTitle>
          <DialogDescription>
            Focus timer, ambient audio, eye &amp; posture nudges, limits, appearance, and portable todo.txt data.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="focus" className="w-full">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="focus">Focus &amp; Audio</TabsTrigger>
            <TabsTrigger value="wellness">Eye &amp; Posture</TabsTrigger>
            <TabsTrigger value="general">General</TabsTrigger>
            <TabsTrigger value="data">todo.txt</TabsTrigger>
          </TabsList>

          <TabsContent value="focus" className="mt-3 space-y-4">
            <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/30 p-3 text-center">
              <div>
                <div className="font-mono text-lg font-bold tabular-nums">{stats.todayMinutes}m</div>
                <div className="text-xs text-muted-foreground">Today</div>
              </div>
              <div>
                <div className="font-mono text-lg font-bold tabular-nums">{stats.weekMinutes}m</div>
                <div className="text-xs text-muted-foreground">Last 7 days</div>
              </div>
              <div>
                <div className="font-mono text-lg font-bold tabular-nums">{stats.todaySessions}</div>
                <div className="text-xs text-muted-foreground">Sessions today</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">Work (m)</span>
                <NumericField
                  id="fw-work"
                  min={1}
                  max={120}
                  value={state.pomodoro.workMinutes}
                  onCommit={(workMinutes) => onUpdatePomodoro({ workMinutes })}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">Short Break (m)</span>
                <NumericField
                  id="fw-sbreak"
                  min={1}
                  max={60}
                  value={state.pomodoro.shortBreakMinutes}
                  onCommit={(shortBreakMinutes) => onUpdatePomodoro({ shortBreakMinutes })}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">Long Break (m)</span>
                <NumericField
                  id="fw-lbreak"
                  min={1}
                  max={60}
                  value={state.pomodoro.longBreakMinutes}
                  onCommit={(longBreakMinutes) => onUpdatePomodoro({ longBreakMinutes })}
                />
              </label>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <div className="space-y-0.5">
                <div className="text-sm font-medium">Focus DND</div>
                <div className="text-xs text-muted-foreground">Mute posture &amp; hydration nudges during work blocks</div>
              </div>
              <Switch
                id="fw-dnd"
                checked={state.pomodoro.dndDuringFocus}
                onCheckedChange={(v) => onUpdatePomodoro({ dndDuringFocus: v })}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-lg border p-3">
              <label className="flex flex-col gap-1 text-xs">
                <span className="flex items-center gap-1 font-medium">
                  <Volume2 className="size-3.5" /> Ambient Noise
                </span>
                <select
                  id="fw-noise"
                  value={state.pomodoro.noiseKind}
                  onChange={(e) => onUpdatePomodoro({ noiseKind: e.target.value as NoiseKind })}
                  className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  <option value="off">Off</option>
                  <option value="white">White Noise</option>
                  <option value="pink">Pink Noise</option>
                  <option value="brown">Brown Noise</option>
                </select>
              </label>
              <label className="flex flex-col justify-center gap-2 text-xs">
                <span className="font-medium">Volume ({Math.round(state.pomodoro.noiseVolume * 100)}%)</span>
                <input
                  id="fw-vol"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={state.pomodoro.noiseVolume}
                  onChange={(e) => onUpdatePomodoro({ noiseVolume: Number(e.target.value) })}
                  className="accent-primary"
                />
              </label>
            </div>
            <div className="text-xs text-muted-foreground">
              Active phase: <strong className="text-foreground">{pomo.phase}</strong> ({formatMmSs(pomo.remainingMs)})
            </div>
          </TabsContent>

          <TabsContent value="wellness" className="mt-3 space-y-3">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div className="space-y-0.5">
                <div className="text-sm font-medium">20-20-20 Eye Rule</div>
                <div className="text-xs text-muted-foreground">20s look-away prompt at interval</div>
              </div>
              <div className="flex items-center gap-2">
                <NumericField
                  min={1}
                  max={120}
                  value={state.wellness.eyeIntervalMinutes}
                  onCommit={(eyeIntervalMinutes) => onUpdateWellness({ eyeIntervalMinutes })}
                  className="h-8 w-16 text-xs"
                />
                <span className="text-xs text-muted-foreground">min</span>
                <Switch
                  checked={state.wellness.eye202020Enabled}
                  onCheckedChange={(v) => onUpdateWellness({ eye202020Enabled: v })}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <div className="space-y-0.5">
                <div className="text-sm font-medium">Posture Check</div>
                <div className="text-xs text-muted-foreground">Gentle posture &amp; shoulder alignment nudge</div>
              </div>
              <div className="flex items-center gap-2">
                <NumericField
                  min={1}
                  max={180}
                  value={state.wellness.postureIntervalMinutes}
                  onCommit={(postureIntervalMinutes) => onUpdateWellness({ postureIntervalMinutes })}
                  className="h-8 w-16 text-xs"
                />
                <span className="text-xs text-muted-foreground">min</span>
                <Switch
                  checked={state.wellness.postureEnabled}
                  onCheckedChange={(v) => onUpdateWellness({ postureEnabled: v })}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <div className="space-y-0.5">
                <div className="text-sm font-medium">Hydration &amp; Stand Break</div>
                <div className="text-xs text-muted-foreground">Periodic stand-up &amp; water reminder</div>
              </div>
              <div className="flex items-center gap-2">
                <NumericField
                  min={1}
                  max={180}
                  value={state.wellness.hydrationIntervalMinutes}
                  onCommit={(hydrationIntervalMinutes) => onUpdateWellness({ hydrationIntervalMinutes })}
                  className="h-8 w-16 text-xs"
                />
                <span className="text-xs text-muted-foreground">min</span>
                <Switch
                  checked={state.wellness.hydrationEnabled}
                  onCheckedChange={(v) => onUpdateWellness({ hydrationEnabled: v })}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="button" size="sm" variant="outline" data-test-nudge="eye" onClick={() => onTestNudge('eye')}>
                <Eye className="size-3.5" /> Test 20-20-20
              </Button>
              <Button type="button" size="sm" variant="outline" data-test-nudge="posture" onClick={() => onTestNudge('posture')}>
                Test Posture
              </Button>
              <Button type="button" size="sm" variant="outline" data-test-nudge="hydration" onClick={() => onTestNudge('hydration')}>
                Test Hydration
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="general" className="mt-3 space-y-3">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  {dark ? <Moon className="size-3.5 text-primary" /> : <Sun className="size-3.5 text-primary" />}
                  Espresso Dark Mode
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Switch between Warm Alabaster light paper and Espresso dark studio
                </div>
              </div>
              <Switch id="set-dark" checked={dark} onCheckedChange={onToggleDark} aria-label="Toggle color mode" />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">Today soft cap</span>
                <NumericField
                  min={1}
                  max={50}
                  value={state.settings.dailySoftCap}
                  onCommit={(dailySoftCap) => onUpdateSettings({ dailySoftCap })}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">Quiet start hr</span>
                <NumericField
                  min={0}
                  max={23}
                  value={state.settings.quietStartHour}
                  onCommit={(quietStartHour) => onUpdateSettings({ quietStartHour })}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">Quiet end hr</span>
                <NumericField
                  min={0}
                  max={23}
                  value={state.settings.quietEndHour}
                  onCommit={(quietEndHour) => onUpdateSettings({ quietEndHour })}
                />
              </label>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="text-xs font-medium">Auto-reschedule overdue tasks to Today on load</span>
              <Switch
                checked={state.settings.autoRescheduleOverdue}
                onCheckedChange={(v) => onUpdateSettings({ autoRescheduleOverdue: v })}
              />
            </div>

            <div className="space-y-1.5 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-medium">
                  <Bell className="size-3.5" /> Browser notifications for reminders &amp; breaks
                </span>
                <Switch
                  checked={state.settings.notificationsEnabled}
                  onCheckedChange={async (v) => {
                    if (v && typeof Notification !== 'undefined') {
                      if (Notification.permission === 'denied') {
                        setNotifDeniedMsg('Notifications are blocked in your browser site settings. In-app chimes and banners still work.');
                        return;
                      }
                      if (Notification.permission === 'default') {
                        const perm = await Notification.requestPermission();
                        if (perm !== 'granted') {
                          setNotifDeniedMsg('Permission not granted — using in-app banners and chimes instead.');
                          return;
                        }
                      }
                    }
                    setNotifDeniedMsg(null);
                    onUpdateSettings({ notificationsEnabled: v });
                  }}
                />
              </div>
              {notifDeniedMsg && <p className="text-[11px] text-amber-700 dark:text-amber-300">{notifDeniedMsg}</p>}
            </div>

            <div className="rounded-lg border p-3">
              <div className="mb-2 text-xs font-semibold">Recent Focus Sessions</div>
              {state.focusSessions.length === 0 ? (
                <p className="text-xs text-muted-foreground">No completed sessions yet.</p>
              ) : (
                <ul className="space-y-1 text-xs">
                  {state.focusSessions.slice(0, 6).map((s) => (
                    <li key={s.id} className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 truncate">
                        {s.kind === 'work' ? <Timer className="size-3 text-primary" /> : <Coffee className="size-3" />}
                        {s.minutes}m — {s.taskTitle}
                      </span>
                      <span className="font-mono text-muted-foreground tabular-nums">{s.completedAt.slice(11, 16)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </TabsContent>

          <TabsContent value="data" className="mt-3 space-y-3">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <FileText className="size-3.5 text-primary" />
              Export tasks as plain text or paste{' '}
              <code className="rounded bg-muted px-1 font-mono text-xs">todo.txt</code> lines to import.
            </p>
            <Textarea
              id="todotxt-textarea"
              rows={9}
              value={todoText}
              onChange={(e) => setTodoText(e.target.value)}
              className="font-mono text-xs"
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button id="todotxt-download" type="button" variant="outline" size="sm" onClick={() => downloadTextFile('todo.txt', todoText)}>
                <Download className="size-3.5" /> Download todo.txt
              </Button>
              <Button
                id="todotxt-import"
                type="button"
                size="sm"
                onClick={() => {
                  if (todoText.trim()) onImportTodoTxt(todoText);
                  onOpenChange(false);
                }}
              >
                <Upload className="size-3.5" /> Import Lines
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

export function EyeBreakDialog({
  open,
  onOpenChange,
  onFinishChime,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onFinishChime: () => void;
}) {
  const [secs, setSecs] = useState(20);

  useEffect(() => {
    if (!open) return;
    setSecs(20);
    const id = window.setInterval(() => {
      setSecs((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          onFinishChime();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, onFinishChime]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent id="eye-break-dialog" className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Eye className="size-4 text-primary" />
            20-20-20 Eye Break
          </DialogTitle>
          <DialogDescription>Look at something 20 feet away for 20 seconds.</DialogDescription>
        </DialogHeader>
        <div id="eye-countdown-num" className="py-4 text-center font-mono text-5xl font-bold tabular-nums">
          {secs === 0 ? 'Done!' : `${secs}s`}
        </div>
        <DialogFooter>
          <Button id="eye-break-done" type="button" onClick={() => onOpenChange(false)}>
            Done / Dismiss
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SavedFilterDialog({
  open,
  onOpenChange,
  defaultQuery,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  defaultQuery: string;
  onSave: (name: string, query: string) => void;
}) {
  const [name, setName] = useState('');
  const [query, setQuery] = useState(defaultQuery);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setQuery(defaultQuery || '#work due:week');
      setError(null);
    }
  }, [open, defaultQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !query.trim()) {
      setError('Both filter name and query are required.');
      return;
    }
    setError(null);
    onSave(name.trim(), query.trim());
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent id="saved-filter-dialog" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Save Custom Filter</DialogTitle>
          <DialogDescription>
            Supports{' '}
            <code className="rounded bg-muted px-1 font-mono text-xs">
              #tag @project p1..p4 due:today|week|overdue|none
            </code>
          </DialogDescription>
        </DialogHeader>
        <form id="saved-filter-form" onSubmit={handleSubmit} className="space-y-3">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium">Filter Name</span>
            <Input
              id="sf-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g., Work This Week"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium">Query</span>
            <Input
              id="sf-query"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (error) setError(null);
              }}
              placeholder="#work due:week"
            />
          </label>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Filter</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function BulkTagDialog({
  open,
  onOpenChange,
  onApply,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onApply: (tag: string) => void;
}) {
  const [tag, setTag] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTag('');
      setError(null);
    }
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tag.trim().replace(/^#/, '');
    if (!clean) {
      setError('Enter a tag name (e.g., urgent).');
      return;
    }
    setError(null);
    onApply(clean);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent id="bulk-tag-dialog" className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Add Tag to Selected Tasks</DialogTitle>
        </DialogHeader>
        <form id="bulk-tag-form" onSubmit={handleSubmit} className="space-y-3">
          <Input
            id="bt-tag"
            value={tag}
            onChange={(e) => {
              setTag(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g., urgent"
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Apply Tag</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function HelpDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const shortcuts = [
    ['n / / / Ctrl+Shift+Space', 'Quick Capture'],
    ['Ctrl+K', 'Focus search'],
    ['j / k', 'Navigate tasks'],
    ['x', 'Complete focused task'],
    ['s', 'Snooze focused task to tomorrow'],
    ['v', 'Cycle List / Board / Time-Block view'],
    ['f', 'Toggle Focus Mode (Today only)'],
    ['?', 'Show this help'],
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent id="help-dialog" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Keyboard className="size-4 text-primary" />
            Keyboard Shortcuts
          </DialogTitle>
          <DialogDescription>Local-first · Zero ads · No account required.</DialogDescription>
        </DialogHeader>
        <ul className="space-y-2 text-sm">
          {shortcuts.map(([keys, desc]) => (
            <li key={keys} className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">{desc}</span>
              <Badge variant="secondary" className="font-mono text-xs">
                {keys}
              </Badge>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button id="help-close" type="button" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
