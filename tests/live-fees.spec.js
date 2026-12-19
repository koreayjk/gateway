const { test, expect } = require('@playwright/test');
const STUB = () => {
  const DB = { terms: [{ id: 't1', code: 'T1' }], fee_rates: [{ code: 'support_fee', label: 'ADVANCE Support Fee', label_ko: 'ADVANCE 지원비', amount_usd: 39, unit: 'credit', note: 'n' }] };
  window.__calls = []; window.__DB = DB;
  class Q { constructor(t) { this.t = t; this.f = []; this.op = 'select' } select() { return this } eq(c, v) { this.f.push(x => x[c] === v); return this } update(r) { this.op = 'update'; this.r = r; return this }
    then(a, b) { return Promise.resolve(this.run()).then(a, b) }
    run() { const rows = DB[this.t]; window.__calls.push([this.op + ':' + this.t, this.r]); if (this.op === 'update') { rows.filter(x => this.f.every(f => f(x))).forEach(x => Object.assign(x, this.r)); return { data: null, error: null } } return { data: rows, error: null } } }
  P.sb = { from: t => new Q(t), rpc: (n, a) => Promise.resolve(n === 'fee_tally' ? { data: { rate: DB.fee_rates[0].amount_usd, rows: [{ code: 'TST-101', title: 'Test', credits: 3, students: 2, fee: 234 }], total: 234 }, error: null } : { data: null, error: null }), storage: { from: () => ({}) } };
  P.me = { role: 'admin', live: true, uid: 'u-ad', name: 'Office', id: 'x' }; location.hash = '#/fees';
};
test('office: fee tally shows the total and saves a changed rate', async ({ page }) => {
  const errs = []; page.on('pageerror', x => errs.push(x.message));
  await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB);
  await expect(page.locator('#fe')).toContainText('$234.00'); await expect(page.locator('#fe')).toContainText('TST-101');
  await page.fill('form[data-code=support_fee] input', '40'); await page.click('form[data-code=support_fee] button');
  await expect.poll(() => page.evaluate(() => __DB.fee_rates[0].amount_usd)).toBe(40);
  expect(errs).toEqual([]);
});
