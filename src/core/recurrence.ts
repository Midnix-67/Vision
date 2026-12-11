import { addDays as addDaysToDate, addMonths, daysInMonth, isWeekend } from '@helpers4/date';
import type { RecurrenceRule } from './types';

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};

export function toLocalDateStr(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(dateStr: string, days: number): string {
  const next = addDaysToDate(parseLocalDate(dateStr), days);
  return next ? toLocalDateStr(next) : dateStr;
}

function nthWeekdayOfMonth(year: number, month: number, nth: number, weekday: number): Date {
  const first = new Date(year, month, 1);
  const offset = (weekday - first.getDay() + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  const maxDays = daysInMonth(first.getFullYear(), first.getMonth() + 1);
  if (day <= maxDays) return new Date(first.getFullYear(), first.getMonth(), day);
  return new Date(first.getFullYear(), first.getMonth(), day - 7);
}

export function addMonthsClamped(baseDate: Date, months: number): Date {
  const desiredDay = baseDate.getDate();
  const targetFirst = addMonths(new Date(baseDate.getFullYear(), baseDate.getMonth(), 1), months);
  if (!targetFirst) {
    return new Date(baseDate.getFullYear(), baseDate.getMonth() + months, desiredDay);
  }
  const maxDays = daysInMonth(targetFirst.getFullYear(), targetFirst.getMonth() + 1);
  return new Date(targetFirst.getFullYear(), targetFirst.getMonth(), Math.min(desiredDay, maxDays));
}

export function computeNextDueDate(
  rule: RecurrenceRule,
  currentDue: string | null,
  completedDate: string = toLocalDateStr()
): string {
  const base = rule.afterCompletion || !currentDue ? completedDate : currentDue;

  if (rule.kind === 'daily') {
    return addDays(base, 1);
  }

  if (rule.kind === 'interval') {
    return addDays(base, Math.max(1, rule.intervalDays || 1));
  }

  if (rule.kind === 'monthly') {
    return toLocalDateStr(addMonthsClamped(parseLocalDate(base), 1));
  }

  if (rule.kind === 'weekday') {
    let next = addDays(base, 1);
    while (isWeekend(parseLocalDate(next))) {
      next = addDays(next, 1);
    }
    return next;
  }

  // nth-weekday (e.g., 2nd Tuesday)
  const d = parseLocalDate(base);
  const nth = rule.nth || 1;
  const wd = rule.weekday ?? d.getDay();
  let candidate = nthWeekdayOfMonth(d.getFullYear(), d.getMonth(), nth, wd);
  if (toLocalDateStr(candidate) <= base) {
    candidate = nthWeekdayOfMonth(d.getFullYear(), d.getMonth() + 1, nth, wd);
  }
  return toLocalDateStr(candidate);
}

export function parseRecurrencePhrase(text: string): { rule: RecurrenceRule | null; cleaned: string } {
  const afterMatch = text.match(/\bevery\s+(\d+)\s+days?\s+after\s+(?:completion|last|done)\b/i);
  if (afterMatch) {
    const n = Math.max(1, Number(afterMatch[1]));
    return {
      rule: { kind: 'interval', intervalDays: n, afterCompletion: true, label: `every ${n}d after done` },
      cleaned: text.replace(afterMatch[0], '').replace(/\s+/g, ' ').trim(),
    };
  }

  const nthMatch = text.match(
    /\b(?:on\s+(?:the\s+)?)?(?:every\s+)?([1-4])(?:st|nd|rd|th)\s+(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat)\b/i
  );
  if (nthMatch) {
    const nth = Number(nthMatch[1]);
    const weekday = WEEKDAY_MAP[nthMatch[2].toLowerCase()];
    const wdName = WEEKDAYS[weekday];
    const suffix = ['st', 'nd', 'rd', 'th'][nth - 1] || 'th';
    return {
      rule: { kind: 'nth-weekday', nth, weekday, label: `${nth}${suffix} ${wdName}` },
      cleaned: text.replace(nthMatch[0], '').replace(/\s+/g, ' ').trim(),
    };
  }

  const everyWeekdayName = text.match(
    /\bevery\s+(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat)\b/i
  );
  if (everyWeekdayName) {
    const weekday = WEEKDAY_MAP[everyWeekdayName[1].toLowerCase()];
    const wdName = WEEKDAYS[weekday];
    return {
      rule: { kind: 'interval', intervalDays: 7, weekday, afterCompletion: false, label: `every ${wdName}` },
      cleaned: text.replace(everyWeekdayName[0], '').replace(/\s+/g, ' ').trim(),
    };
  }

  const weekdayMatch = text.match(/\b(?:every\s+weekdays?|on\s+weekdays?|weekdays)\b/i);
  if (weekdayMatch) {
    return {
      rule: { kind: 'weekday', label: 'every weekday' },
      cleaned: text.replace(weekdayMatch[0], '').replace(/\s+/g, ' ').trim(),
    };
  }

  const otherDayMatch = text.match(/\bevery\s+other\s+day\b/i);
  if (otherDayMatch) {
    return {
      rule: { kind: 'interval', intervalDays: 2, afterCompletion: false, label: 'every 2 days' },
      cleaned: text.replace(otherDayMatch[0], '').replace(/\s+/g, ' ').trim(),
    };
  }

  const otherWeekMatch = text.match(/\bevery\s+other\s+week\b/i);
  if (otherWeekMatch) {
    return {
      rule: { kind: 'interval', intervalDays: 14, afterCompletion: false, label: 'every 2 weeks' },
      cleaned: text.replace(otherWeekMatch[0], '').replace(/\s+/g, ' ').trim(),
    };
  }

  const intervalMatch = text.match(/\bevery\s+(\d+)\s+days?\b/i);
  if (intervalMatch) {
    const n = Math.max(1, Number(intervalMatch[1]));
    return {
      rule: { kind: 'interval', intervalDays: n, afterCompletion: false, label: `every ${n} days` },
      cleaned: text.replace(intervalMatch[0], '').replace(/\s+/g, ' ').trim(),
    };
  }

  const weeksMatch = text.match(/\bevery\s+(\d+)\s+weeks?\b/i) ?? text.match(/\b(?:every\s+week|weekly)\b/i);
  if (weeksMatch) {
    const n = weeksMatch[1] ? Math.max(1, Number(weeksMatch[1])) : 1;
    return {
      rule: {
        kind: 'interval',
        intervalDays: n * 7,
        afterCompletion: false,
        label: n === 1 ? 'weekly' : `every ${n} weeks`,
      },
      cleaned: text.replace(weeksMatch[0], '').replace(/\s+/g, ' ').trim(),
    };
  }

  const monthlyMatch = text.match(/\b(?:every\s+month|monthly)\b/i);
  if (monthlyMatch) {
    return {
      rule: { kind: 'monthly', label: 'monthly' },
      cleaned: text.replace(monthlyMatch[0], '').replace(/\s+/g, ' ').trim(),
    };
  }

  const dailyMatch = text.match(/\b(every\s+day|daily)\b/i);
  if (dailyMatch) {
    return {
      rule: { kind: 'daily', label: 'daily' },
      cleaned: text.replace(dailyMatch[0], '').replace(/\s+/g, ' ').trim(),
    };
  }

  return { rule: null, cleaned: text };
}
