import { levenshteinSimilarity } from '@helpers4/string';
import { addDays, toLocalDateStr } from './recurrence';
import type { Priority, SavedFilter, Task, ViewId } from './types';

export function isSnoozed(task: Task, now: Date = new Date()): boolean {
  if (!task.snoozedUntil) return false;
  return new Date(task.snoozedUntil).getTime() > now.getTime();
}

export function isOverdue(task: Task, todayStr: string = toLocalDateStr()): boolean {
  return task.status !== 'done' && task.status !== 'someday' && Boolean(task.dueDate && task.dueDate < todayStr);
}

export interface CompiledQuery {
  todayStr: string;
  tomorrowStr: string;
  weekEnd: string;
  includeTags: string[];
  excludeTags: string[];
  includeProjects: string[];
  excludeProjects: string[];
  priorities: Priority[];
  dueConds: string[];
  hasConds: string[];
  textTerms: string[];
  excludeTerms: string[];
}

export function compileSearchQuery(query: string, now: Date = new Date()): CompiledQuery {
  const todayStr = toLocalDateStr(now);
  const tomorrowStr = addDays(todayStr, 1);
  const weekEnd = addDays(todayStr, 7);

  const compiled: CompiledQuery = {
    todayStr,
    tomorrowStr,
    weekEnd,
    includeTags: [],
    excludeTags: [],
    includeProjects: [],
    excludeProjects: [],
    priorities: [],
    dueConds: [],
    hasConds: [],
    textTerms: [],
    excludeTerms: [],
  };

  const tokens = query.trim().split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (lower.startsWith('-#') && lower.length > 2) {
      compiled.excludeTags.push(lower.slice(2));
    } else if (lower.startsWith('#') && lower.length > 1) {
      compiled.includeTags.push(lower.slice(1));
    } else if (lower.startsWith('-@') && lower.length > 2) {
      compiled.excludeProjects.push(lower.slice(2));
    } else if (lower.startsWith('@') && lower.length > 1) {
      compiled.includeProjects.push(lower.slice(1));
    } else if (/^p[1-4]$/.test(lower)) {
      compiled.priorities.push(Number(lower[1]) as Priority);
    } else if (lower.startsWith('due:')) {
      compiled.dueConds.push(lower.slice(4));
    } else if (lower.startsWith('has:')) {
      compiled.hasConds.push(lower.slice(4));
    } else if (lower.startsWith('-') && lower.length > 1) {
      compiled.excludeTerms.push(lower.slice(1));
    } else {
      compiled.textTerms.push(lower);
    }
  }
  return compiled;
}

export function scoreTaskQuery(task: Task, compiled: CompiledQuery): number {
  for (const tag of compiled.includeTags) {
    if (!task.tags.includes(tag)) return 0;
  }
  for (const tag of compiled.excludeTags) {
    if (task.tags.includes(tag)) return 0;
  }
  const projLower = (task.project || '').toLowerCase();
  for (const proj of compiled.includeProjects) {
    if (projLower !== proj) return 0;
  }
  for (const proj of compiled.excludeProjects) {
    if (projLower === proj) return 0;
  }
  if (compiled.priorities.length > 0 && !compiled.priorities.includes(task.priority)) {
    return 0;
  }
  for (const cond of compiled.dueConds) {
    if (cond === 'today' && task.dueDate !== compiled.todayStr) return 0;
    if (cond === 'tomorrow' && task.dueDate !== compiled.tomorrowStr) return 0;
    if (cond === 'overdue' && !isOverdue(task, compiled.todayStr)) return 0;
    if (cond === 'week' && (!task.dueDate || task.dueDate < compiled.todayStr || task.dueDate > compiled.weekEnd)) {
      return 0;
    }
    if (cond === 'none' && task.dueDate !== null) return 0;
  }
  for (const cond of compiled.hasConds) {
    if (cond === 'subtasks' && task.subtasks.length === 0) return 0;
    if (cond === 'notes' && !task.notes.trim()) return 0;
    if (cond === 'rec' && !task.recurrence) return 0;
  }

  if (compiled.textTerms.length === 0 && compiled.excludeTerms.length === 0) {
    return 1;
  }

  const titleLower = task.title.toLowerCase();
  const notesLower = task.notes.toLowerCase();
  const subtaskText = task.subtasks.map((s) => s.title.toLowerCase()).join(' ');
  const tagsText = task.tags.join(' ');

  for (const ex of compiled.excludeTerms) {
    if (
      titleLower.includes(ex) ||
      notesLower.includes(ex) ||
      projLower.includes(ex) ||
      tagsText.includes(ex) ||
      subtaskText.includes(ex)
    ) {
      return 0;
    }
  }

  if (compiled.textTerms.length === 0) return 1;

  let totalScore = 0;
  let titleWords: string[] | null = null;

  for (const term of compiled.textTerms) {
    let termScore = 0;
    if (titleLower === term || titleLower.startsWith(term)) {
      termScore = 12;
    } else if (titleLower.includes(term)) {
      termScore = 8;
    } else if (projLower.includes(term) || tagsText.includes(term)) {
      termScore = 6;
    } else if (subtaskText.includes(term)) {
      termScore = 5;
    } else if (notesLower.includes(term)) {
      termScore = 3;
    } else if (term.length >= 4) {
      if (!titleWords) {
        titleWords = `${titleLower} ${projLower} ${tagsText} ${subtaskText}`.split(/[^a-z0-9_-]+/).filter(Boolean);
      }
      for (const word of titleWords) {
        if (Math.abs(word.length - term.length) <= 2 && levenshteinSimilarity(term, word, false) >= 0.72) {
          termScore = 2;
          break;
        }
      }
    }

    if (termScore === 0) return 0;
    totalScore += termScore;
  }

  return totalScore;
}

export function matchesQuery(task: Task, query: string, now: Date = new Date()): boolean {
  return scoreTaskQuery(task, compileSearchQuery(query, now)) > 0;
}

export function filterTasksForView(
  tasks: Task[],
  view: ViewId,
  searchQuery: string,
  savedFilters: SavedFilter[],
  now: Date = new Date()
): Task[] {
  const todayStr = toLocalDateStr(now);
  const weekEnd = addDays(todayStr, 7);
  const compiledFilter = view.startsWith('filter:')
    ? (() => {
        const id = view.slice('filter:'.length);
        const found = savedFilters.find((f) => f.id === id);
        return found ? compileSearchQuery(found.query, now) : null;
      })()
    : null;
  const compiledSearch = searchQuery.trim() ? compileSearchQuery(searchQuery, now) : null;

  const scored: Array<{ task: Task; score: number }> = [];

  for (const t of tasks) {
    if (view === 'archive') {
      if (t.status !== 'done') continue;
    } else {
      if (t.status === 'done') continue;
      if (view === 'someday') {
        if (t.status !== 'someday') continue;
      } else if (view === 'today' || view === 'upcoming' || view === 'all') {
        if (t.status === 'someday') continue;
        if (view === 'today') {
          if (isSnoozed(t, now) || !t.dueDate || t.dueDate > todayStr) continue;
        } else if (view === 'upcoming') {
          if (!t.dueDate || t.dueDate < todayStr || t.dueDate > weekEnd) continue;
        }
      } else if (view.startsWith('project:')) {
        if (t.project !== view.slice('project:'.length)) continue;
      } else if (view.startsWith('tag:')) {
        if (!t.tags.includes(view.slice('tag:'.length))) continue;
      } else if (compiledFilter) {
        if (scoreTaskQuery(t, compiledFilter) === 0) continue;
      }
    }

    if (compiledSearch) {
      const s = scoreTaskQuery(t, compiledSearch);
      if (s === 0) continue;
      scored.push({ task: t, score: s });
    } else {
      scored.push({ task: t, score: 1 });
    }
  }

  const rankByRelevance = Boolean(compiledSearch && compiledSearch.textTerms.length > 0);
  scored.sort((a, b) => {
    if (rankByRelevance && a.score !== b.score) return b.score - a.score;
    if (a.task.order !== b.task.order) return a.task.order - b.task.order;
    if (a.task.priority !== b.task.priority) return a.task.priority - b.task.priority;
    return (a.task.dueDate || '9999-12-31').localeCompare(b.task.dueDate || '9999-12-31');
  });

  return scored.map((entry) => entry.task);
}
