// Every test runs offline from Supabase by default: the project answers "no rows", so the
// website and the portal show their built-in dates. Tests that need the live data mock it
// with their own page.route (registered later, so it wins).
const base = require('@playwright/test');
const SUPABASE = 'https://ypownocwwezwgulhlyny.supabase.co';
const TURNSTILE_STUB = `window.turnstile = (() => { let n = 0; const w = {};
  return { render(el, o) { const id = 'w' + (++n); w[id] = o; el.textContent = 'captcha ok (' + o.language + ')'; setTimeout(() => o.callback && o.callback('test-token'), 0); return id },
    getResponse(id) { return w[id] ? 'test-token' : '' }, reset() {}, remove(id) { delete w[id] } } })();`;

const test = base.test.extend({
  page: async ({ page }, use) => {
    await page.route(SUPABASE + '/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    // Cloudflare Turnstile (the application's captcha): a stand-in that passes at once with 'test-token'
    await page.route('https://challenges.cloudflare.com/**', r => r.fulfill({ contentType: 'application/javascript', body: TURNSTILE_STUB }));
    await use(page);
  }
});
module.exports = { test, expect: base.expect, SUPABASE };
