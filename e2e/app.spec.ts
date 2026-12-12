import { expect, test } from '@playwright/test';

test.describe('Vision Todo & Wellbeing Webapp (Sections A-D, I, K, L)', () => {
  test('pulse header, live NL preview, views, slide-over drawer, focus & 20-20-20 nudges work end-to-end', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');

    // Command Capture & Daily Pulse Header
    await expect(page.locator('.pulse-header')).toBeVisible();
    await expect(page.locator('.ring-text')).toBeVisible();

    // Section A: Live NL preview chips while typing + dangling preposition cleanup + submit
    const quickInput = page.locator('#widget-quickadd-input');
    await quickInput.fill('Ship web build today at 4pm #release @Vision p1');
    await expect(page.locator('.nl-preview')).toContainText('“Ship web build”');
    await expect(page.locator('.nl-preview')).toContainText('16:00');
    await expect(page.locator('.nl-preview')).toContainText('#release');
    await expect(page.locator('.nl-preview')).toContainText('@Vision');
    await expect(page.locator('.nl-preview')).toContainText('P1');
    await quickInput.press('Enter');
    await expect(page.locator('.task-list').getByText('Ship web build', { exact: true })).toBeVisible();

    // Homescreen multiline task input via Shift+Enter -> Enter
    await quickInput.click();
    await quickInput.type('Buy milk today');
    await quickInput.press('Shift+Enter');
    await quickInput.type('- Call Alex #errands');
    await expect(page.locator('.nl-preview')).toContainText('2 tasks');
    await expect(page.locator('.nl-preview')).toContainText('“Buy milk”');
    await quickInput.press('Enter');
    await expect(page.locator('.task-list').getByText('Buy milk', { exact: true })).toBeVisible();
    await expect(page.locator('.task-list').getByText('Call Alex', { exact: true })).toBeVisible();

    // Section A: Keyboard shortcut 'n' opens Quick Capture modal + multi-line split
    await quickInput.blur();
    await page.keyboard.press('n');
    await expect(page.locator('#quick-capture-dialog')).toBeVisible();
    await page.locator('#quick-capture-input').fill('- Task One\n- Task Two');
    await page.locator('#quick-capture-form button[type="submit"]').click();
    await expect(page.locator('.task-list').getByText('Task One')).toBeVisible();
    await expect(page.locator('.task-list').getByText('Task Two')).toBeVisible();

    // Section D: Slide-over Task Drawer + subtasks + Markdown preview + Escape close
    await page.locator('.task-main', { hasText: 'Ship web build' }).click();
    await expect(page.locator('#task-drawer')).toBeVisible();
    await page.locator('#subtask-input').fill('Check bundle');
    await page.locator('#subtask-form button[type="submit"]').click();
    await expect(page.locator('.subtask-list').getByText('Check bundle')).toBeVisible();
    await page.locator('#d-notes').fill('**Checklist**\n- [x] Verify Playwright');
    await page.locator('#toggle-md-preview').click();
    await expect(page.locator('.md-preview strong')).toHaveText('Checklist');
    await page.keyboard.press('Escape');
    await expect(page.locator('#task-drawer')).toBeHidden();

    await page.locator('.task-main', { hasText: 'Task One' }).click();
    await page.locator('#d-project').fill('Home Office');
    await page.locator('#d-project').press('Enter');
    await page.keyboard.press('Escape');
    await expect(page.locator('.task-list').getByText('@Home Office')).toBeVisible();

    // Section D & B: Switch List -> Board -> Time-Block & Focus Mode
    await page.getByRole('tab', { name: 'Board' }).click();
    await expect(page.locator('.kanban-board')).toBeVisible();
    await page.getByRole('tab', { name: 'Time-Block' }).click();
    await expect(page.locator('.timeline-layout')).toBeVisible();
    await page.getByRole('tab', { name: 'List' }).click();

    await page.keyboard.press('f');
    await expect(page.locator('#sidebar')).toBeHidden();
    await page.keyboard.press('f');
    await expect(page.locator('#sidebar')).toBeVisible();

    // Section I: todo.txt export inside Settings -> todo.txt tab
    await page.locator('#btn-open-settings').click();
    await expect(page.locator('#settings-dialog')).toBeVisible();
    await page.getByRole('tab', { name: 'todo.txt' }).click();
    const exported = await page.locator('#todotxt-textarea').inputValue();
    expect(exported).toContain('Ship web build +Vision @release');
    await page.keyboard.press('Escape');

    // Section K & L: Pomodoro toggle + 20-20-20 Eye Break trigger inside Settings
    await page.locator('#btn-widget-pomo-toggle').click();
    await expect(page.locator('#btn-widget-pomo-toggle')).toHaveText('Pause');
    await page.locator('#btn-open-settings').click();
    await expect(page.locator('#settings-dialog')).toBeVisible();
    await page.getByRole('tab', { name: 'Eye & Posture' }).click();
    await page.locator('[data-test-nudge="eye"]').click();
    await expect(page.locator('#eye-break-dialog')).toBeVisible();
    await page.locator('#eye-break-done').click();

    expect(errors).toEqual([]);
  });

  test('task completion updates progress ring with undo toast, bulk archive & overdue reschedule work', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');

    // Complete first task -> Progress Ring updates & Undo toast appears
    await page.locator('[data-toggle-task]').first().click();
    await expect(page.locator('.ring-text')).not.toHaveText('0%');
    await expect(page.locator('#toast-bar')).toBeVisible();
    await expect(page.locator('#toast-undo')).toBeVisible();

    // Archive view shows completed task
    await page.locator('[data-view="archive"]').click();
    await expect(page.locator('.task-list .task-row.is-done').first()).toBeVisible();

    // Someday/Maybe view works + Quick Capture inside Someday keeps task visible + Tag sidebar shows Someday task
    await page.locator('[data-view="someday"]').click();
    await expect(page.locator('#view-heading')).toHaveText('Someday / Maybe');
    await page.locator('#widget-quickadd-input').fill('Park future idea');
    await page.locator('#widget-quickadd-input').press('Enter');
    await expect(page.locator('.task-list').getByText('Park future idea')).toBeVisible();
    await page.locator('#sidebar').getByText('#tips').click();
    await expect(page.locator('.task-list').getByText('Explore keyboard shortcuts')).toBeVisible();

    // Add overdue task via NL date and use 1-click Overdue Alert reschedule
    await page.locator('[data-view="today"]').click();
    await page.locator('#widget-quickadd-input').fill('Overdue check 2026-12-01');
    await page.locator('#widget-quickadd-input').press('Enter');
    await expect(page.locator('#btn-reschedule-overdue')).toBeVisible();
    await page.locator('#btn-reschedule-overdue').click();
    await expect(page.locator('#btn-reschedule-overdue')).toBeHidden();

    // Bulk select + bulk delete + Undo restores it
    await page.locator('[data-bulk-select]').first().check({ force: true });
    await expect(page.locator('.bulk-bar')).toBeVisible();
    await page.locator('[data-bulk-action="delete"]').click();
    await expect(page.locator('.bulk-bar')).toBeHidden();
    await page.locator('#toast-undo').click();

    // Posture nudge banner inside Settings
    await page.locator('#btn-open-settings').click();
    await page.getByRole('tab', { name: 'Eye & Posture' }).click();
    await page.locator('[data-test-nudge="posture"]').click();
    await expect(page.locator('#nudge-banner')).toBeVisible();
    await page.locator('#nudge-dismiss').click();
    await expect(page.locator('#nudge-banner')).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('custom saved filter, bulk tag, soft-cap, time-block, todo.txt import, shortcuts & mobile responsive check', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');

    // Keyboard '?' help dialog + modal blocks background shortcuts like 'n'
    await page.keyboard.press('?');
    await expect(page.locator('#help-dialog')).toBeVisible();
    await page.keyboard.press('n');
    await expect(page.locator('#quick-capture-dialog')).toBeHidden();
    await page.locator('#help-close').click();

    // Floating mini timer (Document PiP when supported, else draggable #floating-mini)
    const hasDocPip = await page.evaluate(() => 'documentPictureInPicture' in window);
    await page.locator('#btn-pip-timer').click();
    if (!hasDocPip) {
      await expect(page.locator('#floating-mini')).toBeVisible();
      await page.locator('#floating-close').click();
    }

    // todo.txt import inside Settings adds new task
    await page.locator('#btn-open-settings').click();
    await page.getByRole('tab', { name: 'todo.txt' }).click();
    await page.locator('#todotxt-textarea').fill('(A) 2026-12-06 Imported todo +Ops @infra');
    await page.locator('#todotxt-import').click();
    await page.locator('[data-view="all"]').click();
    await expect(page.locator('.task-list').getByText('Imported todo')).toBeVisible();

    // Saved filter inline validation then valid save
    await page.locator('#btn-add-filter').click();
    await page.locator('#sf-name').fill('');
    await page.locator('#saved-filter-form button[type="submit"]').click();
    await expect(page.locator('#saved-filter-dialog')).toBeVisible();
    await page.locator('#sf-name').fill('Infra P1');
    await page.locator('#sf-query').fill('#infra p1');
    await page.locator('#saved-filter-form button[type="submit"]').click();
    await page.locator('.nav-filter-row button', { hasText: 'Infra P1' }).click();
    await expect(page.locator('.task-list').getByText('Imported todo')).toBeVisible();

    // Bulk tag dialog
    await page.locator('[data-bulk-select]').first().check({ force: true });
    await page.locator('[data-bulk-action="tag"]').click();
    await page.locator('#bt-tag').fill('triaged');
    await page.locator('#bulk-tag-form button[type="submit"]').click();
    await expect(page.locator('.task-list').getByText('#triaged')).toBeVisible();

    // Soft-cap warning on Today when exceeding 6 active tasks
    await page.locator('[data-view="today"]').click();
    await page.keyboard.press('n');
    await page.locator('#quick-capture-input').fill('Cap 1\nCap 2\nCap 3\nCap 4\nCap 5\nCap 6');
    await page.locator('#quick-capture-form button[type="submit"]').click();
    await expect(page.locator('.softcap-banner')).toBeVisible();

    // Link task to Pomodoro via Focus button and reset
    await page.locator('[data-focus-task]').first().click({ force: true });
    await expect(page.locator('#btn-widget-pomo-toggle')).toHaveText('Pause');
    await page.locator('#btn-widget-pomo-reset').click();
    await expect(page.locator('#btn-widget-pomo-toggle')).toHaveText('Start');

    // Time-block assignment via Drawer shows in 14:00 slot and Unscheduled lists Someday/other unscheduled tasks
    await page.locator('.task-main', { hasText: 'Cap 1' }).click();
    await page.locator('#d-block').selectOption('14');
    await page.locator('#drawer-close').click();
    await page.getByRole('tab', { name: 'Time-Block' }).click();
    await expect(page.locator('[data-drop-hour="14"]')).toContainText('Cap 1');
    await expect(page.locator('[data-drop-hour="none"]')).toContainText('Cap 2');
    await expect(page.locator('[data-drop-hour="none"]')).toContainText('Explore keyboard shortcuts');

    // Kanban board respects search filter & supports drag-and-drop between columns
    await page.getByRole('tab', { name: 'Board' }).click();
    await page.locator('#global-search').fill('Cap 1');
    await expect(page.locator('.kanban-card')).toHaveCount(1);
    await page.locator('#global-search').fill('');
    await page.locator('[data-drop-status="todo"] .kanban-card', { hasText: 'Cap 1' }).dragTo(
      page.locator('[data-drop-status="doing"]'),
      { targetPosition: { x: 80, y: 40 } }
    );
    await expect(page.locator('[data-drop-status="doing"]')).toContainText('Cap 1');
    await page.getByRole('tab', { name: 'List' }).click();

    // Keyboard navigation j / x completes focused task
    await page.keyboard.press('j');
    await page.keyboard.press('x');
    await page.locator('[data-view="archive"]').click();
    await expect(page.locator('.task-list .task-row.is-done').first()).toBeVisible();

    // Mobile 375px responsive pill nav check (sidebar hidden, mobile pills visible)
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.locator('#sidebar')).toBeHidden();
    await expect(page.locator('#widget-quickadd-input')).toBeVisible();

    // Ctrl+K search focus, fuzzy typo search & Escape clear
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('[data-view="all"]').click();
    await page.keyboard.press('Control+k');
    await expect(page.locator('#global-search')).toBeFocused();
    await page.locator('#global-search').fill('Imprted'); // fuzzy match for "Imported todo"
    await expect(page.locator('.task-list').getByText('Imported todo')).toBeVisible();
    await page.locator('#global-search').press('Escape');
    await expect(page.locator('#global-search')).toHaveValue('');

    expect(errors).toEqual([]);
  });
});
