// Center budget UI against an in-memory Supabase stand-in. (Who may write: supabase/tests/rls_test_budget.sql.)
const { test, expect } = require('@playwright/test');
const STUB = () => {
  const DB = { terms: [{ id: 't1', code: 'T1', starts_on: '2027-01-01' }], bereas: [{ country_code: 'MM', country_name: 'Myanmar' }],
    budget_lines: [{ id: 'b1', term_id: 't1', kind: 'income', label: 'Myanmar tuition', country_code: 'MM', qty: 10, unit_usd: 120 }] };
  window.__calls = []; window.__DB = DB;
  class Q { constructor(t) { this.t = t; this.f = []; this.op = 'select' } select() { return this } order() { return this } eq(c, v) { this.f.push(x => x[c] === v); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this }
    then(a, b) { return Promise.resolve(this.run()).then(a, b) }
    run() { const rows = DB[this.t] || [], m = x => this.f.every(f => f(x)); __calls.push([this.op + ':' + this.t, this.r]);
      if (this.op === 'insert') { rows.push({ id: 'n' + rows.length, ...this.r }); return { data: null, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); return { data: null, error: null } }
      if (this.op === 'delete') { DB[this.t] = rows.filter(x => !m(x)); return { data: null, error: null } }
      return { data: rows.filter(m), error: null } } }
  P.sb = { from: t => new Q(t), rpc: n => Promise.resolve({ data: n === 'fee_tally' ? { rate: 39, rows: [], total: 234 } : null, error: null }) };
  P.me = { role: 'admin', live: true, uid: 'u-ad', name: 'Office', id: 'x' }; location.hash = '#/budget';
};
test('office: income, expenses and the balance; the support fee can be added as an expense', async ({ page }) => {
  const errs = []; page.on('pageerror', x => errs.push(x.message));
  await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB);
  await expect(page.locator('#bd')).toContainText('$1,200.00');
  await page.click('[data-act=bdForm][data-kind=expense]'); await page.fill('.md input[name=label]', 'Honorarium'); await page.fill('.md input[name=country_code]', 'mm'); await page.fill('.md input[name=qty]', '2'); await page.fill('.md input[name=unit_usd]', '150'); await page.click('.md form .btn.dk');
  await expect(page.locator('#bd')).toContainText('$300.00'); await expect(page.locator('#bd')).toContainText('$900.00');   // balance 1200 - 300
  await page.click('[data-act=bdFee]'); await expect(page.locator('#bd')).toContainText('$666.00');                          // 900 - 234
  expect((await page.evaluate(() => __DB.budget_lines.find(l => l.label === 'Honorarium'))).country_code).toBe('MM');
  expect(errs).toEqual([]);
});
