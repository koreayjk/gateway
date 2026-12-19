// The public online application: needs the captcha, posts to the Edge Function, shows the result. (Network is stubbed.)
const { test, expect } = require('@playwright/test');
const ignore = /pretendard|jsdelivr|net::ERR|Failed to load resource/i;
const cfg = key => `window.GW_SUPABASE={url:'https://example.invalid',anonKey:'pk',turnstileSiteKey:'${key}'};`;
const fill = async page => { await page.fill('[name=full_name]', 'Kim Minjun'); await page.fill('[name=email]', 'minjun@example.org'); await page.fill('[name=church]', 'Grace Church / Pastor Lee'); await page.selectOption('[name=ministry_area]', 'missions'); await page.check('[name=agree]'); await page.fill('[name=birth_date]', '1990-05-01'); await page.fill('[name=years_christian]', '5'); await page.fill('[name=pastor_name]', 'Pastor Lee'); await page.fill('[name=pastor_email]', 'pastor@example.org'); await page.fill('[name=ref1_name]', 'Ref One'); await page.fill('[name=ref1_contact]', 'ref1@example.org'); await page.check('[name=ethics]') };

test('application is closed (button disabled) until a captcha site key is configured', async ({ page }) => {
  await page.route('**/js/supabase.js', r => r.fulfill({ body: cfg(''), contentType: 'application/javascript' }));
  await page.goto('/admissions/'); await expect(page.locator('#appbtn')).toBeDisabled(); await expect(page.locator('#appmsg')).toContainText('열리지 않았습니다');
});

test('application: captcha required, payload goes to the Edge Function, thanks shown, errors handled', async ({ page }) => {
  const errs = []; page.on('pageerror', x => errs.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) errs.push(m.text()) });
  await page.route('**/js/supabase.js', r => r.fulfill({ body: cfg('test-key'), contentType: 'application/javascript' }));
  await page.route('https://challenges.cloudflare.com/**', r => r.fulfill({ contentType: 'application/javascript', body: 'window.turnstile={render:(el,o)=>{window.__ts=o;return 1},reset:()=>{}};' }));
  let hits = [], status = 429;
  await page.route('https://example.invalid/functions/v1/submit-application', r => { hits.push({ headers: r.request().headers(), body: JSON.parse(r.request().postData()) }); r.fulfill({ status, contentType: 'application/json', body: '{}' }) });
  await page.goto('/admissions/'); await fill(page); await expect(page.locator('#appbtn')).toBeEnabled();
  await page.click('#appbtn'); await expect(page.locator('#appmsg')).toContainText('자동 입력 방지'); expect(hits.length).toBe(0);          // no captcha token yet
  await page.evaluate(() => window.__ts.callback('tok-1')); await page.click('#appbtn'); await expect(page.locator('#appmsg')).toContainText('요청이 많습니다');
  expect(hits[0].body.token).toBe('tok-1'); expect(hits[0].body.answers).toEqual({ full_name: 'Kim Minjun', email: 'minjun@example.org', church: 'Grace Church / Pastor Lee', agree: true, ministry_area: 'missions', ethics: true, birth_date: '1990-05-01', years_christian: '5', pastor_name: 'Pastor Lee', pastor_email: 'pastor@example.org', enrollment_type: 'credit', ref1_name: 'Ref One', ref1_contact: 'ref1@example.org' }); expect(hits[0].body.lang).toBe('ko'); expect(hits[0].headers.apikey).toBe('pk');
  await page.click('#appbtn'); await expect(page.locator('#appmsg')).toContainText('자동 입력 방지');                               // the token was consumed: a new one is needed
  status = 200; await page.evaluate(() => window.__ts.callback('tok-2')); await page.click('#appbtn');
  await expect(page.locator('#appdone')).toBeVisible(); await expect(page.locator('#appform')).toBeHidden(); expect(errs).toEqual([]);
});
