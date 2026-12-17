const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;
const watch = page => { const e = []; page.on('pageerror', x => e.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) e.push(m.text()) }); return e };

test('public pages load without errors and carry the proposal banner + noindex', async ({ page }) => {
  const errs = watch(page);
  for (const p of ['/', '/programs/', '/faculty/', '/admissions/', '/about/', '/contact/']) {
    await page.goto(p); await expect(page.locator('.prop')).toBeVisible();
    expect(await page.locator('meta[name=robots]').getAttribute('content')).toContain('noindex');
  }
  expect(errs).toEqual([]);
});
test('language toggle switches copy', async ({ page, isMobile }) => {
  test.skip(isMobile, 'toggle sits in the desktop nav');
  await page.goto('/'); await page.click('.lang [data-l=en]'); await expect(page.locator('h1')).toContainText('Theology');
  await page.click('.lang [data-l=ko]'); await expect(page.locator('h1')).toContainText('사역');
});
for (const role of ['student', 'professor', 'admin']) {
  test(`portal demo: ${role} dashboard + every nav view renders`, async ({ page, isMobile }) => {
    const errs = watch(page); await page.goto('/portal/'); await page.click(`[data-role=${role}]`);
    await expect(page.locator('.view')).toBeVisible();
    const hrefs = await page.$$eval('.side a.nv', as => as.map(a => a.getAttribute('href')));
    for (const h of hrefs) { await page.evaluate(x => { location.hash = x }, h); await expect(page.locator('.top h1')).toBeVisible() }
    expect(errs).toEqual([]);
  });
}
test('student can submit an assignment and finish a quiz (answers graded server-side stand-in)', async ({ page }) => {
  page.on('dialog', d => d.accept()); await page.goto('/portal/'); await page.click('[data-role=student]');
  await page.evaluate(() => { location.hash = '#/exams' }); await expect(async () => {
    if (!(await page.locator('#pledge').count())) await page.locator('[data-act=startExam]').first().click();
    await page.evaluate(() => { const c = document.querySelector('#pledge'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('[data-act=beginExam]').click() });
  }).toPass({ timeout: 15000 });
  await page.locator('[data-act=submitExam]').dispatchEvent('click'); await expect(page.getByText(/제출 완료|Submitted/)).toBeVisible();
});
test('admin can move an applicant and a student never receives answer keys', async ({ page }) => {
  await page.goto('/portal/'); await page.click('[data-role=admin]'); await page.evaluate(() => { location.hash = '#/admissions' });
  const before = await page.locator('.kk').count(); await page.locator('[data-act=mvApp][data-d="1"]').first().click(); expect(await page.locator('.kk').count()).toBe(before);
  await page.evaluate(() => { P.me = { role: 'student', id: P.db.students[0].id } });
  const leak = await page.evaluate(() => JSON.stringify(P.db.questions).includes('"answer"') || P.db.questions.some(q => 'key' in q));
  expect(leak).toBe(false);
});

test('demo admin: cohorts — filter, enrol a whole cohort, mark a cohort present', async ({ page }) => {
  const errs = watch(page); page.on('dialog', d => d.accept());
  await page.goto('/portal/'); await page.click('[data-role=admin]'); await page.evaluate(() => { location.hash = '#/students' });
  const all = await page.locator('#srows tr').count(); await page.selectOption('select[data-change=sCoh]', '1');
  const c1 = await page.locator('#srows tr').count(); expect(c1).toBeGreaterThan(0); expect(c1).toBeLessThan(all); await expect(page.locator('#srows')).not.toContainText('2기');
  await page.evaluate(() => { location.hash = '#/offerings' }); await expect(page.locator('.top h1')).toContainText('개설강좌'); await page.waitForTimeout(150); await expect(async () => { if (!(await page.locator('.md').count())) await page.locator('[data-act=enrollUI]').first().dispatchEvent('click'); await expect(page.locator('.md [data-act=enrollCoh]')).toHaveCount(2, { timeout: 1500 }) }).toPass({ timeout: 15000 });
  await page.locator('.md [data-act=enrollCoh][data-c="2"]').dispatchEvent('click'); await expect.poll(() => page.evaluate(() => document.querySelectorAll('.md [data-act=unenroll]').length)).toBeGreaterThan(0); await page.evaluate(() => P.close());
  await page.evaluate(() => { location.hash = '#/attendance' }); await page.selectOption('select[data-change=attCohSel]', '2');
  await page.click('[data-act=attCohMark][data-on="1"]'); await expect(page.locator('select[data-change=attLesSel] option').first()).toBeAttached(); await expect(page.locator('p.sm', { hasText: '출석(100%)입니다' })).toHaveText(/(\d+)명 중 \1명이 출석/); expect(errs).toEqual([]);
});

test('demo: a certificate is one Letter page with the Gateway logo', async ({ page }) => {
  const errs = watch(page); await page.goto('/portal/'); await page.click('[data-role=admin]'); await page.evaluate(() => { location.hash = '#/documents' });
  await page.locator('[data-act=issue]').first().click(); const c = page.locator('#cert'); await expect(c).toContainText(/CERTIFICATE OF|OFFICIAL TRANSCRIPT/); await expect(c.locator('img[alt="Gateway Seminary"]')).toBeVisible();
  await expect(page.locator('.md')).toContainText('Letter'); expect(await page.evaluate(() => document.querySelector('#cert').scrollHeight)).toBeLessThanOrEqual(1056);
  await page.emulateMedia({ media: 'print' }); const pages = await page.evaluate(() => Math.ceil(document.querySelector('#cert').getBoundingClientRect().height / 1056 - 0.001)); expect(pages).toBe(1); expect(errs).toEqual([]);
});

test('faculty: cards open a detail dialog, Escape closes it, no face-revealing name', async ({ page }) => {
  await page.goto('/faculty/');
  await expect(page.locator('.fac')).toHaveCount(7);
  await expect(page.locator('body')).not.toContainText('김혁');
  await page.locator('.fac').first().click();
  await expect(page.locator('#facModal [role=dialog]')).toBeVisible();
  await expect(page.locator('#facModal')).toContainText('교무처장');
  await page.keyboard.press('Escape');
  await expect(page.locator('#facModal')).toHaveCount(0);
});
