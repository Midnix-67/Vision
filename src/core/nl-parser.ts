import { addDays, addMonthsClamped, parseRecurrencePhrase, toLocalDateStr } from './recurrence';
import type { Priority, RecurrenceRule } from './types';

export interface ParsedQuickAdd {
  title: string;
  dueDate: string | null;
  dueTime: string | null;
  tags: string[];
  project: string | null;
  priority: Priority;
  recurrence: RecurrenceRule | null;
}

const WEEKDAY_SHORT: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};

const MONTHS: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function nextOccurrenceOfWeekday(now: Date, targetWd: number, isNextPrefix: boolean): string {
  const todayStr = toLocalDateStr(now);
  const currentWd = now.getDay();
  let diff = (targetWd - currentWd + 7) % 7;
  if (diff === 0) diff = 7;
  else if (isNextPrefix && targetWd > currentWd) diff += 7;
  return addDays(todayStr, diff);
}

function resolveMonthDay(now: Date, monthIdx: number, day: number, yearNum?: number): string | null {
  if (day < 1 || day > 31) return null;
  const year = yearNum ?? now.getFullYear();
  let candidate = new Date(year, monthIdx, day);
  if (candidate.getMonth() !== monthIdx) return null; // invalid e.g. Feb 30
  if (!yearNum) {
    const todayStr = toLocalDateStr(now);
    if (toLocalDateStr(candidate) < todayStr) {
      candidate = new Date(year + 1, monthIdx, day);
    }
  }
  return toLocalDateStr(candidate);
}

export function parseQuickAdd(input: string, now: Date = new Date()): ParsedQuickAdd {
  let working = input.trim();
  const todayStr = toLocalDateStr(now);

  // 1. Recurrence first (contains weekday words)
  const recRes = parseRecurrencePhrase(working);
  const recurrence = recRes.rule;
  working = recRes.cleaned;

  // 2. Tags (#tag — must start with a letter so "#1" or "#123" stays in title)
  const tags: string[] = [];
  working = working.replace(/(^|\s)#([a-zA-Z][a-zA-Z0-9_-]*)/g, (_, lead, tag) => {
    const normalized = tag.toLowerCase();
    if (!tags.includes(normalized)) tags.push(normalized);
    return lead;
  });

  // 3. Project (@project or +project — must start with a letter)
  let project: string | null = null;
  working = working.replace(/(^|\s)[@+]([a-zA-Z][a-zA-Z0-9_-]*)/, (_, lead, proj) => {
    project = proj;
    return lead;
  });

  // 4. Priority (p1..p4, !1..!4, or priority:high|med|low)
  let priority: Priority = 4;
  working = working.replace(/(?:^|\s)(?:p|!)([1-4])\b/i, (_, p) => {
    priority = Number(p) as Priority;
    return ' ';
  });
  if (priority === 4) {
    working = working.replace(/\bpriority:(urgent|high|med|medium|low)\b/i, (_, level: string) => {
      const l = level.toLowerCase();
      priority = l === 'urgent' || l === 'high' ? 1 : l === 'med' || l === 'medium' ? 2 : 3;
      return ' ';
    });
  }

  // 5. Time & relative time
  let dueTime: string | null = null;
  let dueDate: string | null = null;

  // 5a. Relative "in N minutes / hours"
  const relTimeMatch = working.match(/\bin\s+(\d+)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/i);
  if (relTimeMatch) {
    const amount = Number(relTimeMatch[1]);
    const unit = relTimeMatch[2].toLowerCase();
    const ms = unit.startsWith('h') ? amount * 3600_000 : amount * 60_000;
    const target = new Date(now.getTime() + ms);
    dueDate = toLocalDateStr(target);
    dueTime = `${String(target.getHours()).padStart(2, '0')}:${String(target.getMinutes()).padStart(2, '0')}`;
    working = working.replace(relTimeMatch[0], ' ');
  }

  // 5b. Explicit 12h time: "(at )5pm", "5:30pm", "5.30 pm"
  if (!dueTime) {
    working = working.replace(/\b(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/i, (full, hStr, mStr, ampm) => {
      let h = Number(hStr);
      const m = Number(mStr || '0');
      if (h >= 1 && h <= 12 && m >= 0 && m < 60) {
        if (ampm.toLowerCase() === 'pm' && h !== 12) h += 12;
        if (ampm.toLowerCase() === 'am' && h === 12) h = 0;
        dueTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        return ' ';
      }
      return full;
    });
  }

  // 5c. Explicit 24h time: "(at )17:00"
  if (!dueTime) {
    working = working.replace(/\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i, (_, hStr: string, mStr: string) => {
      dueTime = `${hStr.padStart(2, '0')}:${mStr}`;
      return ' ';
    });
  }

  // 5d. Named time words: noon, midnight, tonight, this morning/afternoon/evening
  if (!dueTime) {
    if (/\b(?:at\s+)?noon\b/i.test(working)) {
      dueTime = '12:00';
      working = working.replace(/\b(?:at\s+)?noon\b/i, ' ');
    } else if (/\b(?:at\s+)?midnight\b/i.test(working)) {
      dueTime = '00:00';
      working = working.replace(/\b(?:at\s+)?midnight\b/i, ' ');
    } else if (/\btonight\b/i.test(working)) {
      dueTime = '20:00';
      dueDate = dueDate ?? todayStr;
      working = working.replace(/\btonight\b/i, ' ');
    } else if (/\bthis\s+morning\b/i.test(working)) {
      dueTime = '09:00';
      dueDate = dueDate ?? todayStr;
      working = working.replace(/\bthis\s+morning\b/i, ' ');
    } else if (/\bthis\s+afternoon\b/i.test(working)) {
      dueTime = '14:00';
      dueDate = dueDate ?? todayStr;
      working = working.replace(/\bthis\s+afternoon\b/i, ' ');
    } else if (/\bthis\s+evening\b/i.test(working)) {
      dueTime = '18:00';
      dueDate = dueDate ?? todayStr;
      working = working.replace(/\bthis\s+evening\b/i, ' ');
    } else {
      // Bare "at <hour>" (e.g. "Meeting at 3", "Lunch at 12")
      working = working.replace(/\bat\s+(\d{1,2})\b(?![\d:%])/i, (full, hStr) => {
        let h = Number(hStr);
        if (h < 1 || h > 23) return full;
        if (h >= 1 && h <= 7) h += 12;
        dueTime = `${String(h).padStart(2, '0')}:00`;
        return ' ';
      });
    }
  }

  // 6. Dates (optional leading preposition on/by/for/due removed cleanly with token)
  if (!dueDate) {
    const isoMatch = working.match(/\b(?:(?:on|by|for|due)\s+)?(\d{4}-\d{2}-\d{2})\b/i);
    if (isoMatch) {
      dueDate = isoMatch[1];
      working = working.replace(isoMatch[0], ' ');
    }
  }

  if (!dueDate) {
    const monthDay = working.match(
      /\b(?:(?:on|by|for|due)\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/i
    );
    if (monthDay) {
      const resolved = resolveMonthDay(
        now,
        MONTHS[monthDay[1].toLowerCase()],
        Number(monthDay[2]),
        monthDay[3] ? Number(monthDay[3]) : undefined
      );
      if (resolved) {
        dueDate = resolved;
        working = working.replace(monthDay[0], ' ');
      }
    }
  }

  if (!dueDate) {
    const dayMonth = working.match(
      /\b(?:(?:on|by|for|due)\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:,?\s*(\d{4}))?\b/i
    );
    if (dayMonth) {
      const resolved = resolveMonthDay(
        now,
        MONTHS[dayMonth[2].toLowerCase()],
        Number(dayMonth[1]),
        dayMonth[3] ? Number(dayMonth[3]) : undefined
      );
      if (resolved) {
        dueDate = resolved;
        working = working.replace(dayMonth[0], ' ');
      }
    }
  }

  if (!dueDate) {
    const slashMatch = working.match(/\b(?:(?:on|by|for|due)\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/i);
    if (slashMatch) {
      const m = Number(slashMatch[1]);
      const d = Number(slashMatch[2]);
      const y = slashMatch[3] ? Number(slashMatch[3]) : undefined;
      const hasPreposition = /^(?:on|by|for|due)\s+/i.test(slashMatch[0]);
      const isCommonFraction = !y && !hasPreposition && m <= 3 && d <= 4 && m < d;
      if (!isCommonFraction && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        const resolved = resolveMonthDay(now, m - 1, d, y);
        if (resolved) {
          dueDate = resolved;
          working = working.replace(slashMatch[0], ' ');
        }
      }
    }
  }

  if (!dueDate) {
    if (/\b(?:(?:by|for|due|on)\s+)?(today|tod)\b/i.test(working)) {
      dueDate = todayStr;
      working = working.replace(/\b(?:(?:by|for|due|on)\s+)?(today|tod)\b/i, ' ');
    } else if (/\b(?:(?:by|for|due|on)\s+)?day\s+after\s+tomorrow\b/i.test(working)) {
      dueDate = addDays(todayStr, 2);
      working = working.replace(/\b(?:(?:by|for|due|on)\s+)?day\s+after\s+tomorrow\b/i, ' ');
    } else if (/\b(?:(?:by|for|due|on)\s+)?(tomorrow|tom)\b/i.test(working)) {
      dueDate = addDays(todayStr, 1);
      working = working.replace(/\b(?:(?:by|for|due|on)\s+)?(tomorrow|tom)\b/i, ' ');
    } else if (/\b(?:(?:by|for|due|on)\s+)?this\s+weekend\b/i.test(working)) {
      dueDate = nextOccurrenceOfWeekday(now, 6, false);
      working = working.replace(/\b(?:(?:by|for|due|on)\s+)?this\s+weekend\b/i, ' ');
    } else if (/\b(?:(?:by|for|due|on)\s+)?(?:eow|end\s+of\s+(?:the\s+)?week)\b/i.test(working)) {
      dueDate = now.getDay() === 5 ? todayStr : nextOccurrenceOfWeekday(now, 5, false);
      working = working.replace(/\b(?:(?:by|for|due|on)\s+)?(?:eow|end\s+of\s+(?:the\s+)?week)\b/i, ' ');
    } else if (/\b(?:(?:by|for|due|on)\s+)?(?:eom|end\s+of\s+(?:the\s+)?month)\b/i.test(working)) {
      dueDate = toLocalDateStr(new Date(now.getFullYear(), now.getMonth() + 1, 0));
      working = working.replace(/\b(?:(?:by|for|due|on)\s+)?(?:eom|end\s+of\s+(?:the\s+)?month)\b/i, ' ');
    } else if (/\b(?:(?:by|for|due|on)\s+)?next\s+week\b/i.test(working)) {
      dueDate = addDays(todayStr, 7);
      working = working.replace(/\b(?:(?:by|for|due|on)\s+)?next\s+week\b/i, ' ');
    } else if (/\b(?:(?:by|for|due|on)\s+)?next\s+month\b/i.test(working)) {
      dueDate = toLocalDateStr(addMonthsClamped(now, 1));
      working = working.replace(/\b(?:(?:by|for|due|on)\s+)?next\s+month\b/i, ' ');
    } else {
      const inRel = working.match(/\bin\s+(\d+)\s+(days?|weeks?|months?)\b/i);
      if (inRel) {
        const n = Number(inRel[1]);
        const unit = inRel[2].toLowerCase();
        if (unit.startsWith('d')) dueDate = addDays(todayStr, n);
        else if (unit.startsWith('w')) dueDate = addDays(todayStr, n * 7);
        else dueDate = toLocalDateStr(addMonthsClamped(now, n));
        working = working.replace(inRel[0], ' ');
      } else {
        // Match full weekday names, unambiguous short names (mon..fri), or sun/sat only with preposition/modifier
        const wdMatch = working.match(
          /\b(?:(?:on|by|for|due)\s+)?(?:(this|next)\s+)?(sunday|monday|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|monday|mon|saturday)\b|\b(?:on|by|for|due|this|next)\s+(sun|sat)\b/i
        );
        if (wdMatch) {
          const modifier = (wdMatch[1] || '').toLowerCase();
          const dayTok = (wdMatch[2] || wdMatch[3] || '').toLowerCase();
          const targetWd = WEEKDAY_SHORT[dayTok];
          const isNext = modifier === 'next' || /\bnext\s+(?:sun|sat)\b/i.test(wdMatch[0]);
          dueDate = nextOccurrenceOfWeekday(now, targetWd, isNext);
          working = working.replace(wdMatch[0], ' ');
        }
      }
    }
  }

  // If recurrence has a target weekday (e.g. "every Friday"), start dueDate on that weekday
  if (!dueDate && recurrence?.weekday !== undefined && recurrence.kind === 'interval') {
    dueDate = nextOccurrenceOfWeekday(now, recurrence.weekday, false);
  }

  if (!dueDate && (dueTime || recurrence)) {
    dueDate = todayStr;
  }

  // Clean stray trailing connectors left behind when a time/date phrase was extracted
  let cleaned = working.replace(/\s+/g, ' ').trim();
  if (dueDate || dueTime || recurrence) {
    cleaned = cleaned.replace(/(?:^|\s+)(?:at|on|by|for)$/i, '').trim();
  }
  const title = cleaned || input.trim();

  return { title, dueDate, dueTime, tags, project, priority, recurrence };
}

export function splitPastedTasks(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:(?:[-*•]|\d+[.)])\s*)?(?:\[[ xX]?\]\s*)?/, '').trim())
    .filter((line) => line.length > 0);
}
