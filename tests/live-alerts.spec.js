// Phase 9a UI: learning alerts (the rules themselves are covered by supabase/tests/rls_test_alerts.sql).
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;
const STUB = () => {
  const T = { profiles: [{ id: 's1', full_name: 'Kim Student' }], offerings: [{ id: 'o1', course_id: 'c1' }], courses: [{ id: 'c1', code: 'TST-101', title: 'T' }] };
  window.__calls = [];
  const q = t => { const r = { data: T[t], error: null }; const p = Promise.resolve(r); p.select = () => p; return p };
  P.sb = { from: q, rpc: (n, a) => { __calls.push([n, a]); return Promise.resolve({ data: [{ student_id: 's1', offering_id: 'o1', overdue: 2, last_activity: null, lessons_total: 4, lessons_done: 1, reasons: ['overdue', 'inactive'] }], error: null }) } };
  P.me = { role: 'admin', live: true, uid: 'u-ad', name: 'Tester', id: 'x' }; location.hash = '#/attendance';
};
test('admin: types thresholds, sees flagged students', async ({ page }) => {
  const errs = []; page.on('pageerror', x => errs.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) errs.push(m.text()) });
  await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB);
  await expect(page.locator('input[name=days]')).toHaveValue(''); await page.fill('input[name=days]', '7'); await page.fill('input[name=min]', '2'); await page.click('form[data-submit=alRun] .btn');
  await expect(page.locator('#al')).toContainText('Kim Student'); await expect(page.locator('#al')).toContainText('TST-101'); await expect(page.locator('#al .chip')).toHaveCount(2);
  expect(await page.evaluate(() => __calls[0])).toEqual(['learning_alerts', { p_inactive_days: 7, p_overdue_min: 2 }]); expect(errs).toEqual([]);
});
