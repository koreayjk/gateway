// Accessibility: axe-core must find no serious or critical violations on the public pages and on the demo portal screens (light + dark sections).
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const run = async page => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.filter(v => ['serious', 'critical'].includes(v.impact));
const fmt = v => v.map(x => `${x.id}: ${x.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`);

for (const path of ['/', '/about/', '/faculty/', '/programs/', '/admissions/', '/contact/'])
  test('public page ' + path, async ({ page }) => { await page.goto(path); await page.waitForLoadState('networkidle'); expect(fmt(await run(page))).toEqual([]) });

for (const role of ['student', 'professor', 'admin'])
  test('demo portal: ' + role + ' (login + every view)', async ({ page }) => {
    await page.goto('/portal/'); await expect(page.locator('[data-role=' + role + ']')).toBeVisible(); expect(fmt(await run(page))).toEqual([]);   // login screen
    await page.click('[data-role=' + role + ']'); await expect(page.locator('.view')).toBeVisible();
    const hrefs = await page.$$eval('.side a.nv', as => as.map(a => a.getAttribute('href'))), bad = [];
    for (const h of hrefs) { await page.evaluate(x => { location.hash = x }, h); await expect(page.locator('.top h1')).toBeVisible(); const v = fmt(await run(page)); if (v.length) bad.push(h + ' → ' + v.join(' ; ')) }
    expect(bad).toEqual([]);
  });
