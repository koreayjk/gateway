// Public site: every page in every language, on desktop and mobile.
const { test, expect } = require('./fixtures');
const { LANGS, PAGES, MENU_PAGES, open, scrollThrough, layoutIssues, axe } = require('./helpers');

for (const pg of PAGES.concat(['404.html'])) {
  for (const lang of LANGS) {
    test(`${pg || 'home'} [${lang}] loads cleanly`, async ({ page }, info) => {
      const problems = await open(page, pg, lang);
      await scrollThrough(page);
      problems.push(...await layoutIssues(page));
      expect(await page.evaluate(() => document.documentElement.lang)).toBe(lang === 'zh' ? 'zh-Hans' : lang);
      if (MENU_PAGES.includes(pg)) {
        const chips = await page.locator('#subnav a').count();
        expect(chips, 'sub-nav has section links').toBeGreaterThan(0);
      }
      // the accessibility audit is the slowest step: run it on desktop for en and ko
      if (info.project.name === 'desktop' && (lang === 'en' || lang === 'ko')) problems.push(...await axe(page));
      expect(problems).toEqual([]);
    });
  }
}

test('home: the statement lights its gold words in every language', async ({ page }) => {
  const expected = { en: 3, ko: 3, zh: 3, es: 3 };
  for (const lang of LANGS) {
    await open(page, '', lang);
    const gold = await page.locator('.lit .w.g').count();
    expect(gold, lang).toBe(expected[lang]);
  }
});

test('photos load as AVIF or WebP, never the JPEG originals', async ({ page }) => {
  const images = [];
  page.on('response', r => { if (/\/img\/[^/]+\.(jpg|webp|avif)$/.test(r.url())) images.push(r.url().split('/').pop()) });
  await open(page, 'academics/', 'en');
  await scrollThrough(page);
  await page.waitForTimeout(500);
  expect(images.length).toBeGreaterThan(1);
  expect(images.filter(f => f.endsWith('.jpg') && f !== 'og.jpg')).toEqual([]);
});

test('menu: desktop dropdowns or the mobile menu reach every section page', async ({ page }, info) => {
  await open(page, '', 'en');
  if (info.project.name === 'desktop') {
    await page.hover('.mi:nth-child(4) .mt');
    await expect(page.locator('.mi:nth-child(4) .dd')).toBeVisible();
    await expect(page.locator('.mi:nth-child(4) .dd a').first()).toHaveAttribute('href', /admissions\/#apply$/);
  } else {
    await page.click('.burger');
    await expect(page.locator('#mnav')).toBeVisible();
    await expect(page.locator('.burger')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#mnav .mgt')).toHaveCount(6);
    await page.keyboard.press('Escape');
    await expect(page.locator('#mnav')).toBeHidden();
  }
});

test('language choice is shared between the site and the portal', async ({ page }) => {
  // plain navigation: open() would preset the language again on every page load
  await page.goto('');
  await page.waitForFunction(() => typeof I18N !== 'undefined' && I18N.lang === 'en');
  await page.selectOption('.nav select.lang', 'es');
  await page.waitForFunction(() => I18N.lang === 'es');
  await page.goto('portal/');
  await page.waitForFunction(() => typeof I18N !== 'undefined' && I18N.lang === 'es');
  await expect(page.locator('.login-card h2')).toHaveText('Bienvenidos a casa.');
});

test('admissions inquiry: validates, then builds an email to the office', async ({ page }) => {
  await open(page, 'admissions/', 'ko');
  await page.locator('#inquire').scrollIntoViewIfNeeded();
  await page.click('#inqForm button[type=submit]');
  await expect(page.locator('#inqErr')).toHaveText('아래 3개 항목을 확인해 주세요.');
  await expect(page.locator('#inqName')).toBeFocused();
  await expect(page.locator('#inqName')).toHaveAttribute('aria-invalid', 'true');
  await page.fill('#inqName', '김민준');
  await page.fill('#inqEmail', 'family@example.com');
  await page.selectOption('#inqGrade', 'Grade 3');
  await page.check('#inqTrial');
  await page.fill('#inqMsg', '방문 상담을 원합니다.');
  await page.click('#inqForm button[type=submit]');
  await expect(page.locator('#inqDone')).toBeVisible();
  const href = await page.locator('#inqForm').getAttribute('data-mailto');
  const u = new URL(href);
  expect(u.protocol + u.pathname).toBe('mailto:office@bvcca.com');
  expect(u.searchParams.get('subject')).toBe('Admissions inquiry — 김민준 (Grade 3)');
  const body = u.searchParams.get('body');
  expect(body).toContain('Grade of interest: Grade 3');   // labels stay English for the office
  expect(body).toContain('Free 3-day trial: Yes');
  expect(body).toContain('방문 상담을 원합니다.');          // the family's own words, as written
});

test('visit section links to map directions', async ({ page }) => {
  await open(page, 'admissions/', 'en');
  await expect(page.locator('#visit a[href^="https://www.google.com/maps/dir/"]')).toHaveCount(1);
  await expect(page.locator('#visit a[href^="https://maps.apple.com/"]')).toHaveCount(1);
});

test('student life: gallery filters and opens photos in the viewer', async ({ page }) => {
  await open(page, 'student-life/', 'ko');
  const items = page.locator('#gal .gi');
  await expect(items).toHaveCount(108);
  await page.click('.gfilter [data-f="athletics"]');
  await expect(page.locator('.gfilter [data-f="athletics"]')).toHaveAttribute('aria-pressed', 'true');
  const shown = await page.locator('#gal .gi:not([hidden])').count();
  expect(shown).toBeGreaterThan(5);
  expect(shown).toBeLessThan(108);
  await page.locator('#gal .gi:not([hidden])').first().click();
  const lb = page.locator('#lb');
  await expect(lb).toBeVisible();
  await expect(lb.locator('img')).toHaveAttribute('alt', '체육');
  await expect(lb.locator('img')).toHaveJSProperty('complete', true);
  expect(await lb.locator('img').evaluate(i => i.naturalWidth)).toBeGreaterThan(0);
  await expect(lb.locator('.lb-n')).toHaveText(`1 / ${shown}`);
  await page.keyboard.press('ArrowRight');
  await expect(lb.locator('.lb-n')).toHaveText(`2 / ${shown}`);
  await page.keyboard.press('Escape');
  await expect(lb).toBeHidden();
});

test('section heroes never clip the headline, even in a short wide window', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop window sizes');
  for (const size of [{ width: 1000, height: 500 }, { width: 1440, height: 600 }, { width: 1280, height: 420 }]) {
    await page.setViewportSize(size);
    for (const pg of PAGES.filter(p => p)) {
      for (const lang of ['en', 'es']) {
        await open(page, pg, lang);
        const r = await page.evaluate(() => {
          const h = document.querySelector('.phero h1'), nav = document.querySelector('#nav');
          return h && { top: h.getBoundingClientRect().top, navBottom: nav.getBoundingClientRect().bottom };
        });
        if (r) expect(r.top, `${pg} [${lang}] ${size.width}x${size.height}`).toBeGreaterThanOrEqual(r.navBottom);
      }
    }
  }
});

test('student life: the Welcome Back video loads only after play is pressed', async ({ page }) => {
  const videos = [];
  page.on('request', r => { if (r.url().endsWith('.mp4')) videos.push(r.url()) });
  await open(page, 'student-life/', 'en');
  await page.locator('.gv-play').scrollIntoViewIfNeeded();
  expect(videos).toEqual([]);
  await page.click('.gv-play');
  const v = page.locator('.gvid video');
  await expect(v).toHaveAttribute('controls', '');
  await expect.poll(() => v.evaluate(el => el.readyState)).toBeGreaterThan(0);
  expect(videos.some(u => u.endsWith('welcome-back.mp4'))).toBe(true);
});

test('school calendar: month grid, every date, .ics download', async ({ page }) => {
  await open(page, 'student-life/', 'en');
  const cal = page.locator('#cal');
  await cal.locator('[data-m="2026-11"]').click();
  await expect(cal.locator('.cal-head h3')).toHaveText('November 2026');
  // Thanksgiving week is a no-school block; the 20th is a 1:00 PM release
  await expect(cal.locator('td.c-off')).toHaveCount(5);
  await expect(cal.locator('td.c-early span')).toHaveText('20');
  await expect(cal.locator('.cal-list')).toContainText('Thanksgiving Feast & Auction');
  await cal.locator('[data-step="1"]').click();
  await expect(cal.locator('.cal-head h3')).toHaveText('December 2026');
  await expect(cal.locator('td.c-sat')).toHaveCount(3);
  await cal.locator('[data-m="2027-05"]').click();
  await expect(cal.locator('[data-step="1"]')).toBeDisabled();
  await expect(cal.locator('td.c-last span')).toHaveText('12');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#calIcs')]);
  const body = require('fs').readFileSync(await dl.path(), 'utf8');
  expect(body).toContain('BEGIN:VCALENDAR');
  expect(body).toContain('DTSTART;VALUE=DATE:20261123');
  expect((body.match(/BEGIN:VEVENT/g) || []).length).toBeGreaterThan(50);
});

test('footer: Staff sign-in opens the portal with the school-account form open', async ({ page }) => {
  await open(page, '', 'ko');
  const link = page.locator('footer .legal-links a', { hasText: '교직원 로그인' });
  await expect(link).toHaveAttribute('href', /portal\/#signin$/);
  await link.click();
  await expect(page).toHaveURL(/portal\/#signin$/);
  await expect(page.locator('#signin')).toHaveAttribute('open', '');
});
