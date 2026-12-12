import type React from 'react';
import { useMemo } from 'react';
import {
  AlertTriangle,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ParsedTaskChips } from '../components/AppDialogs';
import { isOverdue, isSnoozed } from '../core/filters';
import { parseQuickAdd, splitPastedTasks } from '../core/nl-parser';
import { toLocalDateStr } from '../core/recurrence';
import type { AppState } from '../core/types';
import { formatMmSs, type PomodoroSnapshot } from '../focus/pomodoro';
import type { NudgeKind } from '../wellness/nudges';

interface WidgetStripProps {
  state: AppState;
  pomo: PomodoroSnapshot;
  nextNudge: { kind: NudgeKind; ms: number } | null;
  quickText: string;
  onQuickTextChange: (val: string) => void;
  onQuickSubmit: (raw: string) => void;
  onRescheduleOverdue: () => void;
  onPomoToggle: () => void;
  onPomoSkip: () => void;
  onPomoReset: () => void;
  onOpenFloat: () => void;
}

export function WidgetStrip({
  state,
  pomo,
  nextNudge,
  quickText,
  onQuickTextChange,
  onQuickSubmit,
  onRescheduleOverdue,
  onPomoToggle,
  onPomoSkip,
  onPomoReset,
  onOpenFloat,
}: WidgetStripProps) {
  const todayStr = toLocalDateStr();
  const { activeToday, doneToday, overdue } = useMemo(() => {
    const active = state.tasks.filter(
      (t) => t.status !== 'done' && t.status !== 'someday' && !isSnoozed(t) && t.dueDate === todayStr
    );
    const done = state.tasks.filter(
      (t) => t.status === 'done' && t.completedAt && toLocalDateStr(new Date(t.completedAt)) === todayStr
    );
    const over = state.tasks.filter((t) => isOverdue(t, todayStr) && !isSnoozed(t));
    return { activeToday: active, doneToday: done, overdue: over };
  }, [state.tasks, todayStr]);

  const totalToday = activeToday.length + doneToday.length;
  const pct = totalToday === 0 ? 0 : Math.round((doneToday.length / totalToday) * 100);
  const r = 20;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;

  const parsedLines = useMemo(() => splitPastedTasks(quickText), [quickText]);

  const liveParsed = useMemo(() => {
    if (parsedLines.length === 0) return null;
    return parseQuickAdd(parsedLines[0]);
  }, [parsedLines]);

  const phaseLabel =
    pomo.phase === 'work' ? 'Focus' : pomo.phase === 'shortBreak' ? 'Short Break' : 'Long Break';

  const submitQuickAdd = () => {
    if (!quickText.trim()) return;
    onQuickSubmit(quickText);
    onQuickTextChange('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitQuickAdd();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submitQuickAdd();
    }
  };

  return (
    <section
      aria-label="Command capture and daily pulse"
      className="pulse-header grid grid-cols-1 gap-3 lg:grid-cols-[1fr_auto]"
    >
      {/* Part 1: Spotlight Quick Capture + Live NL Token Preview */}
      <div className="flex flex-col justify-center gap-2 rounded-xl border bg-card px-4 py-3 shadow-xs transition-shadow focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/15">
        <form id="widget-quickadd-form" onSubmit={handleSubmit} className="flex items-start gap-2">
          <Sparkles className="mt-2.5 size-4 shrink-0 text-primary" />
          <Textarea
            id="widget-quickadd-input"
            rows={1}
            value={quickText}
            onChange={(e) => onQuickTextChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Capture a task... e.g. Call mom tomorrow 5pm #family @Personal p1 (Shift+Enter for new line)"
            autoComplete="off"
            aria-label="Quick add task"
            className="min-h-9 max-h-36 flex-1 resize-none border-0 bg-transparent px-1 py-1.5 text-sm shadow-none focus-visible:ring-0"
          />
          <kbd className="mt-1.5 hidden rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground sm:inline-block">
            /
          </kbd>
          <Button type="submit" size="sm" className="mt-0.5 h-8 px-3">
            <Plus className="size-3.5" />
            Add
          </Button>
        </form>

        {/* Live NL parser chips or subtle syntax hint */}
        {liveParsed ? (
          <ParsedTaskChips
            parsed={liveParsed}
            count={parsedLines.length}
            showTitle
            className="nl-preview pl-6 animate-fade-up"
          />
        ) : (
          <p className="pl-6 text-[11px] text-muted-foreground">
            Supports <span className="font-mono">tomorrow 5pm</span>, <span className="font-mono">#tag</span>,{' '}
            <span className="font-mono">@project</span>, <span className="font-mono">p1–p4</span>,{' '}
            <span className="font-mono">every weekday</span>, or <span className="font-mono">Shift+Enter</span> for multiline.
          </p>
        )}
      </div>

      {/* Part 2: Daily Pulse Strip (Progress Ring + Conditional Overdue + Active Focus Pomodoro) */}
      <div
        className={`relative flex flex-wrap items-center gap-3 overflow-hidden rounded-xl border px-4 py-2.5 shadow-xs transition-colors ${
          pomo.running ? 'border-primary/45 bg-primary/[0.045]' : 'bg-card'
        }`}
      >
        {/* Progress Ring */}
        <div className="flex items-center gap-2.5 pr-1">
          <svg
            width="50"
            height="50"
            viewBox="0 0 52 52"
            aria-label={`${doneToday.length} of ${totalToday} done today`}
            className="shrink-0"
          >
            <circle cx="26" cy="26" r={r} className="fill-none stroke-muted" strokeWidth="5" />
            <circle
              cx="26"
              cy="26"
              r={r}
              className="fill-none stroke-primary transition-all duration-500 ease-out"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circ.toFixed(1)}
              strokeDashoffset={offset.toFixed(1)}
              transform="rotate(-90 26 26)"
            />
            <text x="26" y="30" textAnchor="middle" className="ring-text fill-foreground font-mono text-[11px] font-bold">
              {pct}%
            </text>
          </svg>
          <div>
            <div className="font-mono text-sm font-semibold tabular-nums">
              {doneToday.length}/{totalToday}
            </div>
            <div className="text-[11px] text-muted-foreground">done today</div>
          </div>
        </div>

        {/* Conditional Overdue Pill */}
        {overdue.length > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/45 bg-amber-500/10 px-2.5 py-1.5">
            <AlertTriangle className="size-3.5 text-amber-600 dark:text-amber-400" />
            <span className="text-xs font-medium text-amber-800 dark:text-amber-200">{overdue.length} overdue</span>
            <Button
              id="btn-reschedule-overdue"
              type="button"
              size="xs"
              variant="outline"
              onClick={onRescheduleOverdue}
              className="h-6 border-amber-500/40 bg-background/70 px-2 text-[11px] hover:bg-amber-500/15"
            >
              Move to Today
            </Button>
          </div>
        )}

        <div className="hidden h-8 w-px bg-border sm:block" />

        {/* Live Pomodoro Pill */}
        <div className="flex items-center gap-2.5">
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-block size-2 rounded-full ${
                  pomo.running ? 'bg-primary animate-live-dot' : 'bg-muted-foreground/40'
                }`}
              />
              <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                {phaseLabel}
              </span>
              {nextNudge && (
                <span className="hidden text-[11px] text-muted-foreground xl:inline">
                  · {nextNudge.kind} {formatMmSs(nextNudge.ms)}
                </span>
              )}
            </div>
            <div className="max-w-[160px] truncate text-xs text-muted-foreground" title={pomo.linkedTaskTitle}>
              {pomo.linkedTaskTitle}
            </div>
          </div>

          <strong id="widget-pomo-clock" className="font-mono text-xl font-bold tracking-tight tabular-nums">
            {formatMmSs(pomo.remainingMs)}
          </strong>

          <div className="flex items-center gap-1">
            <Button id="btn-widget-pomo-toggle" type="button" size="xs" onClick={onPomoToggle}>
              {pomo.running ? <Pause className="size-3" /> : <Play className="size-3" />}
              {pomo.running ? 'Pause' : 'Start'}
            </Button>
            <Button
              id="btn-widget-pomo-skip"
              type="button"
              size="icon-xs"
              variant="outline"
              onClick={onPomoSkip}
              title="Skip phase"
            >
              <SkipForward className="size-3" />
            </Button>
            <Button
              id="btn-widget-pomo-reset"
              type="button"
              size="icon-xs"
              variant="outline"
              onClick={onPomoReset}
              title="Reset timer"
            >
              <RotateCcw className="size-3" />
            </Button>
            <Button
              id="btn-pip-timer"
              type="button"
              size="icon-xs"
              variant="ghost"
              onClick={onOpenFloat}
              title="Floating mini timer"
            >
              <PictureInPicture2 className="size-3.5" />
            </Button>
          </div>
        </div>
        {pomo.running && pomo.totalMs > 0 && (
          <div
            aria-hidden="true"
            className="absolute bottom-0 left-0 h-[3px] bg-primary transition-all duration-700 ease-linear"
            style={{ width: `${Math.min(100, Math.max(0, ((pomo.totalMs - pomo.remainingMs) / pomo.totalMs) * 100))}%` }}
          />
        )}
      </div>
    </section>
  );
}
