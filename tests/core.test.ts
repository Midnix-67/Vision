import { describe, expect, test } from 'bun:test';
import { compileSearchQuery, filterTasksForView, matchesQuery, scoreTaskQuery } from '../src/core/filters';
import { renderMarkdownSafe } from '../src/core/markdown';
import { parseQuickAdd, splitPastedTasks } from '../src/core/nl-parser';
import { computeNextDueDate } from '../src/core/recurrence';
import { createDefaultState, TodoStore } from '../src/core/store';
import { exportTasksToTodoTxt, importTasksFromTodoTxt } from '../src/core/todotxt';
import { computeFocusStats, formatMmSs, PomodoroTimer } from '../src/focus/pomodoro';
import { isQuietHours, NudgeScheduler } from '../src/wellness/nudges';

describe('NL parser & paste splitter (Section A)', () => {
  test('parses date, time, tag, project, priority, and recurrence', () => {
    const now = new Date(2026, 11, 6, 10, 0); // 2026-12-06 Sunday
    const parsed = parseQuickAdd('Call mom tomorrow 5pm #family @Personal p1 every weekday', now);
    expect(parsed.title).toBe('Call mom');
    expect(parsed.dueDate).toBe('2026-12-07');
    expect(parsed.dueTime).toBe('17:00');
    expect(parsed.tags).toEqual(['family']);
    expect(parsed.project).toBe('Personal');
    expect(parsed.priority).toBe(1);
    expect(parsed.recurrence?.kind).toBe('weekday');
  });

  test('strips dangling prepositions and supports month-day, relative time, noon, eow/eom', () => {
    const now = new Date(2026, 11, 6, 10, 0); // 2026-12-06 Sunday

    const p1 = parseQuickAdd('Call mom tomorrow at 5pm', now);
    expect(p1.title).toBe('Call mom');
    expect(p1.dueDate).toBe('2026-12-07');
    expect(p1.dueTime).toBe('17:00');

    const p2 = parseQuickAdd('Submit taxes by Friday at noon', now);
    expect(p2.title).toBe('Submit taxes');
    expect(p2.dueDate).toBe('2026-12-11');
    expect(p2.dueTime).toBe('12:00');

    const p3 = parseQuickAdd('Dentist on Dec 15 at 3', now);
    expect(p3.title).toBe('Dentist');
    expect(p3.dueDate).toBe('2026-12-15');
    expect(p3.dueTime).toBe('15:00');

    const p4 = parseQuickAdd('Pay rent on 3rd Jan 2027', now);
    expect(p4.title).toBe('Pay rent');
    expect(p4.dueDate).toBe('2027-01-03');

    const p5 = parseQuickAdd('Check oven in 45 mins', now);
    expect(p5.title).toBe('Check oven');
    expect(p5.dueDate).toBe('2026-12-06');
    expect(p5.dueTime).toBe('10:45');

    const p6 = parseQuickAdd('Close books eom', now);
    expect(p6.title).toBe('Close books');
    expect(p6.dueDate).toBe('2026-12-31');

    const p7 = parseQuickAdd('Finish slides tomorrow by 5pm', now);
    expect(p7.title).toBe('Finish slides');
    expect(p7.dueDate).toBe('2026-12-07');
    expect(p7.dueTime).toBe('17:00');

    const jan31 = new Date(2027, 0, 31, 9, 0);
    const p8 = parseQuickAdd('Pay bill next month', jan31);
    expect(p8.dueDate).toBe('2027-02-28');
  });

  test('avoids false positives on English words like sun/sat, issue #123, fractions, and emails', () => {
    const now = new Date(2026, 11, 6, 10, 0);

    const sun = parseQuickAdd('Walk in the sun', now);
    expect(sun.title).toBe('Walk in the sun');
    expect(sun.dueDate).toBeNull();

    const sat = parseQuickAdd('I sat on the bench', now);
    expect(sat.title).toBe('I sat on the bench');
    expect(sat.dueDate).toBeNull();

    const frac = parseQuickAdd('Use 1/2 cup milk', now);
    expect(frac.title).toBe('Use 1/2 cup milk');
    expect(frac.dueDate).toBeNull();

    const issue = parseQuickAdd('Fix issue #123 for bob@acme.com', now);
    expect(issue.title).toBe('Fix issue #123 for bob@acme.com');
    expect(issue.tags).toEqual([]);
    expect(issue.project).toBeNull();
  });

  test('splits multi-line pasted list and strips bullets/checkboxes', () => {
    const lines = splitPastedTasks('- Buy milk\n* [ ] Send invoice\n1. Book dentist\n\n  [x] Done item');
    expect(lines).toEqual(['Buy milk', 'Send invoice', 'Book dentist', 'Done item']);
  });
});

describe('Recurrence engine (Section C)', () => {
  test('weekday recurrence skips Saturday and Sunday', () => {
    // 2026-12-11 is Friday
    const next = computeNextDueDate({ kind: 'weekday', label: 'every weekday' }, '2026-12-11', '2026-12-11');
    expect(next).toBe('2026-12-14'); // Monday
  });

  test('2nd Tuesday recurrence computes next month 2nd Tuesday', () => {
    // Dec 2026: Dec 1 is Tue -> 2nd Tue is Dec 8. After Dec 8 -> Jan 2027 2nd Tue (Jan 12).
    const next = computeNextDueDate(
      { kind: 'nth-weekday', nth: 2, weekday: 2, label: '2nd tuesday' },
      '2026-12-08',
      '2026-12-08'
    );
    expect(next).toBe('2027-01-12');
  });

  test('afterCompletion bases next due date on completion date', () => {
    const next = computeNextDueDate(
      { kind: 'interval', intervalDays: 3, afterCompletion: true, label: 'every 3d after done' },
      '2026-12-01',
      '2026-12-06'
    );
    expect(next).toBe('2026-12-09');
  });

  test('parses weekly, every N weeks, every Monday, every other day, and monthly clamping', () => {
    const now = new Date(2026, 11, 6, 9, 0); // Sunday
    const w = parseQuickAdd('Weekly sync every 2 weeks', now);
    expect(w.recurrence?.intervalDays).toBe(14);
    expect(w.recurrence?.label).toBe('every 2 weeks');

    const mon = parseQuickAdd('Standup every Monday at 9:30am', now);
    expect(mon.title).toBe('Standup');
    expect(mon.dueDate).toBe('2026-12-07');
    expect(mon.dueTime).toBe('09:30');
    expect(mon.recurrence?.label).toBe('every monday');

    const other = parseQuickAdd('Water plants every other day', now);
    expect(other.recurrence?.intervalDays).toBe(2);

    const nextMonth = computeNextDueDate({ kind: 'monthly', label: 'monthly' }, '2026-01-31', '2026-01-31');
    expect(nextMonth).toBe('2026-02-28');
  });
});

describe('Markdown XSS safety & todo.txt (Section I)', () => {
  test('escapes raw HTML/scripts and blocks javascript: URLs', () => {
    const html = renderMarkdownSafe('<script>alert(1)</script> **bold** [bad](javascript:alert(1)) [ok](https://example.com)');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('href="https://example.com"');
  });

  test('exports and re-imports todo.txt preserving priority, project, tags, due, done', () => {
    const store = new TodoStore(createDefaultState('2026-12-06'));
    const [t] = store.addQuickTasks('Ship release @Vision #launch p1', '2026-12-06');
    store.toggleTask(t.id, '2026-12-06');
    const txt = exportTasksToTodoTxt([store.getState().tasks.find((x) => x.id === t.id)!]);
    expect(txt).toContain('(A)');
    expect(txt).toContain('+Vision');
    expect(txt).toContain('@launch');
    expect(txt).toContain('due:2026-12-06');

    const imported = importTasksFromTodoTxt(txt);
    expect(imported).toHaveLength(1);
    expect(imported[0].status).toBe('done');
    expect(imported[0].priority).toBe(1);
    expect(imported[0].project).toBe('Vision');
    expect(imported[0].tags).toEqual(['launch']);
  });
});

describe('Store, filters, snooze, auto-reschedule, bulk (Sections B & D)', () => {
  test('completing a recurring task archives it and spawns next occurrence', () => {
    const store = new TodoStore(createDefaultState('2026-12-06'));
    const beforeCount = store.getState().tasks.length;
    const [task] = store.addQuickTasks('Water plants every 3 days after completion', '2026-12-06');
    store.toggleTask(task.id, '2026-12-06');

    const tasks = store.getState().tasks;
    expect(tasks.length).toBe(beforeCount + 2);
    const archived = tasks.find((t) => t.id === task.id);
    const spawned = tasks.find((t) => t.id !== task.id && t.title === 'Water plants');
    expect(archived?.status).toBe('done');
    expect(spawned?.status).toBe('todo');
    expect(spawned?.dueDate).toBe('2026-12-09');
  });

  test('snooze hides task from Today and autoReschedule moves overdue tasks', () => {
    const now = new Date(2026, 11, 6, 10, 0);
    const store = new TodoStore(createDefaultState('2026-12-06'));
    const [overdue] = store.addQuickTasks('Missed bill', '2026-12-01');
    const moved = store.autoRescheduleOverdue(true, '2026-12-06');
    expect(moved).toBe(1);
    expect(store.getState().tasks.find((t) => t.id === overdue.id)?.dueDate).toBe('2026-12-06');

    store.snoozeTask(overdue.id, '1h', now);
    const todayList = filterTasksForView(store.getState().tasks, 'today', '', [], now);
    expect(todayList.some((t) => t.id === overdue.id)).toBe(false);
  });

  test('matchesQuery filters by #tag, @project, priority, negation, subtasks, and fuzzy typos', () => {
    const store = new TodoStore(createDefaultState('2026-12-06'));
    const [created] = store.addQuickTasks('Audit API #security @Backend p1', '2026-12-06');
    store.updateTask(created.id, {
      notes: 'Verify release checklist',
      subtasks: [{ id: 's1', title: 'Rotate signing tokens', done: false }],
    });
    const t = store.getState().tasks.find((x) => x.id === created.id)!;
    expect(matchesQuery(t, '#security @backend p1')).toBe(true);
    expect(matchesQuery(t, '#frontend')).toBe(false);
    expect(matchesQuery(t, '-#frontend #security')).toBe(true);
    expect(matchesQuery(t, '-#security')).toBe(false);
    expect(matchesQuery(t, 'has:subtasks has:notes')).toBe(true);
    expect(matchesQuery(t, 'Rotate')).toBe(true); // subtask match
    expect(matchesQuery(t, 'scurity')).toBe(true); // 1-char typo fuzzy match via @helpers4/string
  });

  test('filterTasksForView ranks title matches above notes matches and scales across 2,000 tasks', () => {
    const store = new TodoStore(createDefaultState('2026-12-06'));
    const [notesOnly] = store.addQuickTasks('Quarterly cleanup', '2026-12-06');
    store.updateTask(notesOnly.id, { notes: 'Review deployment pipeline' });
    const [titleMatch] = store.addQuickTasks('Deployment pipeline check', '2026-12-06');

    const ranked = filterTasksForView(store.getState().tasks, 'all', 'deployment', []);
    expect(ranked[0].id).toBe(titleMatch.id);
    expect(ranked[1].id).toBe(notesOnly.id);

    // 2,000-task search benchmark using pre-compiled query
    const largeList = Array.from({ length: 2000 }, (_, i) => ({
      ...titleMatch,
      id: `t-${i}`,
      title: i === 1500 ? 'Needle release audit' : `Routine item ${i}`,
      notes: '',
      priority: (i === 1500 ? 1 : 4) as 1 | 4,
      order: i,
    }));
    const compiled = compileSearchQuery('needle audit p1');
    const t0 = performance.now();
    const hits = largeList.filter((item) => scoreTaskQuery(item, compiled) > 0);
    const elapsedMs = performance.now() - t0;
    expect(hits).toHaveLength(1);
    expect(elapsedMs).toBeLessThan(50);
  });

  test('bulkAction tags, deletes, and supports undo()', () => {
    const store = new TodoStore(createDefaultState('2026-12-06'));
    const [a, b] = store.addQuickTasks('Alpha\nBeta', '2026-12-06');
    store.bulkAction([a.id, b.id], { type: 'tag', tag: 'batch' });
    expect(store.getState().tasks.find((t) => t.id === a.id)?.tags).toContain('batch');
    store.bulkAction([a.id], { type: 'delete' });
    expect(store.getState().tasks.some((t) => t.id === a.id)).toBe(false);
    expect(store.undo()).toBe(true);
    expect(store.getState().tasks.some((t) => t.id === a.id)).toBe(true);
  });

  test('tag/project/filter views include someday tasks, someday capture defaults to someday, reorder swaps, and load recovers from bad JSON', () => {
    const store = new TodoStore(createDefaultState('2026-12-06'));
    const tipsList = filterTasksForView(store.getState().tasks, 'tag:tips', '', []);
    expect(tipsList.some((t) => t.status === 'someday')).toBe(true);

    const [parked] = store.addQuickTasks('Learn piano', null, 'someday');
    expect(parked.status).toBe('someday');
    expect(filterTasksForView(store.getState().tasks, 'someday', '', []).some((t) => t.id === parked.id)).toBe(true);

    const [t1, t2] = store.addQuickTasks('First\nSecond', '2026-12-06');
    const o1 = t1.order;
    const o2 = t2.order;
    store.reorderTask(t1.id, t2.id);
    expect(store.getState().tasks.find((t) => t.id === t1.id)?.order).toBe(o2);
    expect(store.getState().tasks.find((t) => t.id === t2.id)?.order).toBe(o1);

    const prevStorage = globalThis.localStorage;
    try {
      const mem: Record<string, string> = { vision_todo_v1: '{bad-json' };
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
          getItem: (k: string) => mem[k] ?? null,
          setItem: (k: string, v: string) => { mem[k] = v; },
        },
      });
      const recovered = new TodoStore();
      expect(recovered.storageWarning).toContain('unreadable');
      expect(recovered.getState().tasks.length).toBeGreaterThan(0);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prevStorage });
    }
  });
});

describe('Pomodoro & Wellness Nudges (Sections K & L)', () => {
  test('Pomodoro timer completes phase, enters longBreak on 4th cycle, and counts local focus stats', () => {
    const completed: string[] = [];
    let fakeNow = 1_000_000;
    const timer = new PomodoroTimer(
      () => ({
        workMinutes: 25,
        shortBreakMinutes: 5,
        longBreakMinutes: 15,
        dndDuringFocus: true,
        noiseKind: 'off',
        noiseVolume: 0.2,
      }),
      (phase) => completed.push(phase)
    );
    timer.linkTask('t1', 'Deep work');
    for (let i = 0; i < 4; i++) {
      timer.setPhase('work');
      timer.start();
      fakeNow = Date.now() + 26 * 60_000;
      expect(timer.tick(fakeNow)).toBe(true);
    }
    expect(completed).toEqual(['work', 'work', 'work', 'work']);
    expect(timer.getSnapshot().phase).toBe('longBreak');
    expect(formatMmSs(65_000)).toBe('01:05');

    // Local 00:30 AM stays counted for local day regardless of UTC offset
    const localAfterMidnight = new Date(2026, 11, 6, 0, 30);
    const stats = computeFocusStats(
      [{ id: 's1', taskId: 't1', taskTitle: 'Deep work', minutes: 25, kind: 'work', completedAt: localAfterMidnight.toISOString() }],
      new Date(2026, 11, 6, 10, 0)
    );
    expect(stats.todayMinutes).toBe(25);
    expect(stats.todaySessions).toBe(1);
  });

  test('NudgeScheduler triggers 20-20-20 and respects DND', () => {
    const start = 1_000_000;
    const sched = new NudgeScheduler(start);
    const cfg = {
      eye202020Enabled: true,
      eyeIntervalMinutes: 20,
      postureEnabled: true,
      postureIntervalMinutes: 45,
      hydrationEnabled: true,
      hydrationIntervalMinutes: 60,
    };
    expect(sched.poll(cfg, true, start + 25 * 60_000)).toBeNull();
    const ev = sched.poll(cfg, false, start + 21 * 60_000);
    expect(ev?.kind).toBe('eye');
    expect(ev?.requiresCountdown20s).toBe(true);
    expect(isQuietHours(22, 7, new Date(2026, 11, 6, 23, 0))).toBe(true);
    expect(isQuietHours(22, 7, new Date(2026, 11, 6, 14, 0))).toBe(false);
  });
});
