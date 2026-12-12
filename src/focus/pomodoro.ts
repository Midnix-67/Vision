import { addDays, toLocalDateStr } from '../core/recurrence';
import type { FocusSession, PomodoroConfig } from '../core/types';

export type PomodoroPhase = 'work' | 'shortBreak' | 'longBreak';

export interface PomodoroSnapshot {
  phase: PomodoroPhase;
  running: boolean;
  remainingMs: number;
  totalMs: number;
  linkedTaskId: string | null;
  linkedTaskTitle: string;
  completedWorkCount: number;
}

export class PomodoroTimer {
  private phase: PomodoroPhase = 'work';
  private running = false;
  private remainingMs: number;
  private totalMs: number;
  private targetEndMs: number | null = null;
  private linkedTaskId: string | null = null;
  private linkedTaskTitle = 'Free focus session';
  private completedWorkCount = 0;

  constructor(
    private getConfig: () => PomodoroConfig,
    private onComplete: (phase: PomodoroPhase, completedMinutes: number, taskId: string | null, taskTitle: string) => void
  ) {
    const mins = this.getConfig().workMinutes;
    this.totalMs = mins * 60_000;
    this.remainingMs = this.totalMs;
  }

  linkTask(id: string | null, title: string): void {
    this.linkedTaskId = id;
    this.linkedTaskTitle = title || 'Free focus session';
  }

  setPhase(phase: PomodoroPhase): void {
    this.phase = phase;
    this.running = false;
    this.targetEndMs = null;
    const cfg = this.getConfig();
    const mins = phase === 'work' ? cfg.workMinutes : phase === 'shortBreak' ? cfg.shortBreakMinutes : cfg.longBreakMinutes;
    this.totalMs = Math.max(1, mins) * 60_000;
    this.remainingMs = this.totalMs;
  }

  start(): void {
    if (this.running) return;
    if (this.remainingMs <= 0) this.setPhase(this.phase);
    this.running = true;
    this.targetEndMs = Date.now() + this.remainingMs;
  }

  pause(): void {
    if (!this.running) return;
    this.tick();
    this.running = false;
    this.targetEndMs = null;
  }

  toggle(): void {
    if (this.running) this.pause();
    else this.start();
  }

  skip(): void {
    const next: PomodoroPhase =
      this.phase === 'work'
        ? (this.completedWorkCount + 1) % 4 === 0
          ? 'longBreak'
          : 'shortBreak'
        : 'work';
    this.setPhase(next);
  }

  reset(): void {
    this.setPhase(this.phase);
  }

  tick(nowMs: number = Date.now()): boolean {
    if (!this.running || this.targetEndMs === null) return false;
    this.remainingMs = Math.max(0, this.targetEndMs - nowMs);
    if (this.remainingMs > 0) return false;

    const finishedPhase = this.phase;
    const finishedMins = Math.round(this.totalMs / 60_000);
    if (finishedPhase === 'work') this.completedWorkCount += 1;

    const next: PomodoroPhase =
      finishedPhase === 'work'
        ? this.completedWorkCount % 4 === 0
          ? 'longBreak'
          : 'shortBreak'
        : 'work';

    this.setPhase(next);
    this.onComplete(finishedPhase, finishedMins, this.linkedTaskId, this.linkedTaskTitle);
    return true;
  }

  getSnapshot(): PomodoroSnapshot {
    return {
      phase: this.phase,
      running: this.running,
      remainingMs: this.remainingMs,
      totalMs: this.totalMs,
      linkedTaskId: this.linkedTaskId,
      linkedTaskTitle: this.linkedTaskTitle,
      completedWorkCount: this.completedWorkCount,
    };
  }
}

export function formatMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function computeFocusStats(sessions: FocusSession[], now: Date = new Date()): {
  todayMinutes: number;
  weekMinutes: number;
  todaySessions: number;
} {
  const todayStr = toLocalDateStr(now);
  const weekStart = addDays(todayStr, -6);
  let todayMinutes = 0;
  let weekMinutes = 0;
  let todaySessions = 0;

  for (const s of sessions) {
    if (s.kind !== 'work') continue;
    const parsed = new Date(s.completedAt);
    const d = Number.isNaN(parsed.getTime()) ? s.completedAt.slice(0, 10) : toLocalDateStr(parsed);
    if (d === todayStr) {
      todayMinutes += s.minutes;
      todaySessions += 1;
    }
    if (d >= weekStart && d <= todayStr) {
      weekMinutes += s.minutes;
    }
  }
  return { todayMinutes, weekMinutes, todaySessions };
}
