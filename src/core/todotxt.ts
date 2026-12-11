import { parseRecurrencePhrase, toLocalDateStr } from './recurrence';
import type { Priority, Task } from './types';

const PRIORITY_TO_LETTER: Record<Priority, string> = { 1: 'A', 2: 'B', 3: 'C', 4: 'D' };
const LETTER_TO_PRIORITY: Record<string, Priority> = { A: 1, B: 2, C: 3, D: 4 };

export function exportTasksToTodoTxt(tasks: Task[]): string {
  return tasks
    .map((t) => {
      const parts: string[] = [];
      if (t.status === 'done') {
        parts.push('x');
        parts.push((t.completedAt || toLocalDateStr()).slice(0, 10));
      }
      if (t.priority < 4) {
        parts.push(`(${PRIORITY_TO_LETTER[t.priority]})`);
      }
      parts.push(t.createdAt.slice(0, 10));
      parts.push(t.title);
      if (t.project) parts.push(`+${t.project}`);
      for (const tag of t.tags) parts.push(`@${tag}`);
      if (t.dueDate) parts.push(`due:${t.dueDate}`);
      if (t.recurrence) parts.push(`rec:${t.recurrence.label.replace(/\s+/g, '_')}`);
      return parts.join(' ');
    })
    .join('\n');
}

export function importTasksFromTodoTxt(raw: string): Omit<Task, 'id' | 'order'>[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.map((line) => {
    let rest = line;
    let done = false;
    let completedAt: string | null = null;
    let priority: Priority = 4;
    let createdAt = new Date().toISOString();
    let dueDate: string | null = null;
    let project: string | null = null;
    const tags: string[] = [];

    if (rest.startsWith('x ')) {
      done = true;
      rest = rest.slice(2).trim();
      const compDate = rest.match(/^(\d{4}-\d{2}-\d{2})\s+/);
      if (compDate) {
        completedAt = `${compDate[1]}T12:00:00.000Z`;
        rest = rest.slice(compDate[0].length);
      } else {
        completedAt = new Date().toISOString();
      }
    }

    const prioMatch = rest.match(/^\(([A-D])\)\s+/);
    if (prioMatch) {
      priority = LETTER_TO_PRIORITY[prioMatch[1]] || 4;
      rest = rest.slice(prioMatch[0].length);
    }

    const createdMatch = rest.match(/^(\d{4}-\d{2}-\d{2})\s+/);
    if (createdMatch) {
      createdAt = `${createdMatch[1]}T09:00:00.000Z`;
      rest = rest.slice(createdMatch[0].length);
    }

    const dueMatch = rest.match(/\bdue:(\d{4}-\d{2}-\d{2})\b/);
    if (dueMatch) {
      dueDate = dueMatch[1];
      rest = rest.replace(dueMatch[0], ' ');
    }

    let recurrence = null;
    const recMatch = rest.match(/\brec:([^\s]+)/);
    if (recMatch) {
      recurrence = parseRecurrencePhrase(recMatch[1].replace(/_/g, ' ')).rule;
      rest = rest.replace(recMatch[0], ' ');
    }

    rest = rest.replace(/(^|\s)\+([a-zA-Z0-9_-]+)/, (_, lead, p) => {
      project = p;
      return lead;
    });

    rest = rest.replace(/(^|\s)@([a-zA-Z0-9_-]+)/g, (_, lead, t) => {
      const norm = t.toLowerCase();
      if (!tags.includes(norm)) tags.push(norm);
      return lead;
    });

    const title = rest.replace(/\s+/g, ' ').trim() || line;

    return {
      title,
      notes: '',
      status: done ? 'done' : 'todo',
      priority,
      dueDate,
      dueTime: null,
      timeBlockHour: null,
      tags,
      project,
      subtasks: [],
      recurrence,
      snoozedUntil: null,
      createdAt,
      completedAt,
    };
  });
}
