import type { WellnessConfig } from '../core/types';

export type NudgeKind = 'eye' | 'posture' | 'hydration';

export interface NudgeEvent {
  kind: NudgeKind;
  title: string;
  body: string;
  requiresCountdown20s: boolean;
}

const NUDGE_COPY: Record<NudgeKind, Omit<NudgeEvent, 'kind'>> = {
  eye: {
    title: '20-20-20 Eye Break',
    body: 'Look at something 20 feet away for 20 seconds to relax eye strain.',
    requiresCountdown20s: true,
  },
  posture: {
    title: 'Posture Check',
    body: 'Drop your shoulders, unclench your jaw, and align your screen at eye level.',
    requiresCountdown20s: false,
  },
  hydration: {
    title: 'Hydration & Stand Break',
    body: 'Take a sip of water and stand or stretch for 30 seconds.',
    requiresCountdown20s: false,
  },
};

export class NudgeScheduler {
  private lastFired: Record<NudgeKind, number>;

  constructor(nowMs: number = Date.now()) {
    this.lastFired = { eye: nowMs, posture: nowMs, hydration: nowMs };
  }

  reset(kind?: NudgeKind, nowMs: number = Date.now()): void {
    if (kind) {
      this.lastFired[kind] = nowMs;
    } else {
      this.lastFired = { eye: nowMs, posture: nowMs, hydration: nowMs };
    }
  }

  nextDueInMs(cfg: WellnessConfig, nowMs: number = Date.now()): { kind: NudgeKind; ms: number } | null {
    const candidates: Array<{ kind: NudgeKind; enabled: boolean; mins: number }> = [
      { kind: 'eye', enabled: cfg.eye202020Enabled, mins: cfg.eyeIntervalMinutes },
      { kind: 'posture', enabled: cfg.postureEnabled, mins: cfg.postureIntervalMinutes },
      { kind: 'hydration', enabled: cfg.hydrationEnabled, mins: cfg.hydrationIntervalMinutes },
    ];
    let best: { kind: NudgeKind; ms: number } | null = null;
    for (const c of candidates) {
      if (!c.enabled) continue;
      const dueAt = this.lastFired[c.kind] + Math.max(1, c.mins) * 60_000;
      const ms = Math.max(0, dueAt - nowMs);
      if (!best || ms < best.ms) best = { kind: c.kind, ms };
    }
    return best;
  }

  poll(cfg: WellnessConfig, dndMuted: boolean, nowMs: number = Date.now()): NudgeEvent | null {
    if (dndMuted) return null;

    const checks: Array<{ kind: NudgeKind; enabled: boolean; mins: number }> = [
      { kind: 'eye', enabled: cfg.eye202020Enabled, mins: cfg.eyeIntervalMinutes },
      { kind: 'posture', enabled: cfg.postureEnabled, mins: cfg.postureIntervalMinutes },
      { kind: 'hydration', enabled: cfg.hydrationEnabled, mins: cfg.hydrationIntervalMinutes },
    ];

    for (const c of checks) {
      if (!c.enabled) continue;
      const intervalMs = Math.max(1, c.mins) * 60_000;
      if (nowMs - this.lastFired[c.kind] >= intervalMs) {
        this.lastFired[c.kind] = nowMs;
        return { kind: c.kind, ...NUDGE_COPY[c.kind] };
      }
    }
    return null;
  }

  triggerNow(kind: NudgeKind, nowMs: number = Date.now()): NudgeEvent {
    this.lastFired[kind] = nowMs;
    return { kind, ...NUDGE_COPY[kind] };
  }
}

export function isQuietHours(startHour: number, endHour: number, now: Date = new Date()): boolean {
  const h = now.getHours();
  if (startHour === endHour) return false;
  if (startHour < endHour) return h >= startHour && h < endHour;
  return h >= startHour || h < endHour;
}
