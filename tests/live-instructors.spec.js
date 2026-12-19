// Instructor application tracking UI against an in-memory Supabase stand-in. (Who may use it: supabase/tests/rls_test_instructor_apps.sql.)
const { test, expect } = require('@playwright/test');
const STUB = () => {
  let n = 0;
  const DB = { instructor_applications: [{ id: 'i1', full_name: 'Kim Teacher', subject_area: 'Old Testament', status: 'received', received_on: '2026-12-01', sent_on: null, decided_on: null }], instructor_app_files: [] };
  window.__calls = []; window.__DB = DB; window.__files = [];
  class Q { constructor(t) { this.t = t; this.f = []; this.op = 'select' } select() { return this } order() { return this } eq(c, v) { this.f.push(x => x[c] === v); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this }
    then(a, b) { return Promise.resolve(this.run()).then(a, b) }
    run() { const rows = DB[this.t] || [], m = x => this.f.every(f => f(x)); __calls.push([this.op + ':' + this.t, this.r]);
      if (this.op === 'insert') { rows.push({ id: 'n' + (++n), status: 'received', received_on: '2026-12-19', created_at: new Date().toISOString(), ...this.r }); return { data: null, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); return { data: null, error: null } }
      if (this.op === 'delete') { DB[this.t] = rows.filter(x => !m(x)); return { data: null, error: null } }
      return { data: rows.filter(m).slice(), error: null } } }
  const storage = { from: () => ({ upload: (p) => { __files.push(p); return Promise.resolve({ error: null }) }, remove: ps => { window.__files = __files.filter(x => !ps.includes(x)); return Promise.resolve({ error: null }) }, createSignedUrl: () => Promise.resolve({ data: { signedUrl: 'about:blank' }, error: null }) }) };
  P.sb = { storage, from: t => new Q(t), rpc: () => Promise.resolve({ data: null, error: null }) };
  P.me = { role: 'admin', live: true, uid: 'u-ad', name: 'Office', id: 'x' }; location.hash = '#/instructors';
};
test('office: add an application, attach the form, mark it sent to Gateway and approved', async ({ page }) => {
  const errs = []; page.on('pageerror', x => errs.push(x.message)); page.on('dialog', d => d.accept());
  await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB);
  await expect(page.locator('#ins')).toContainText('Kim Teacher');
  await page.click('[data-act=insForm]'); await page.fill('.md input[name=full_name]', 'Lee Instructor'); await page.click('.md form .btn.dk'); await expect(page.locator('#ins')).toContainText('Lee Instructor');
  await page.click('[data-act=insOpen][data-id=i1]');
  await page.fill('.md input[name=label]', 'Registration form'); await page.setInputFiles('.md input[name=file]', { name: 'form.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await page.click('.md [data-submit=insFileAdd] .btn.dk'); await expect(page.locator('.md')).toContainText('form.pdf');
  expect(await page.evaluate(() => __files[0].startsWith('i1/'))).toBe(true);
  await page.click('.md [data-act=insStatus][data-s=sent]'); await expect(page.locator('#ins')).toContainText('Gateway 전달');
  const sent = await page.evaluate(() => __DB.instructor_applications.find(r => r.id === 'i1')); expect(sent.status).toBe('sent'); expect(sent.sent_on).toMatch(/^\d{4}-\d\d-\d\d$/);
  await page.click('[data-act=insOpen][data-id=i1]'); await page.click('.md [data-act=insStatus][data-s=approved]');
  const ok = await page.evaluate(() => __DB.instructor_applications.find(r => r.id === 'i1')); expect(ok.status).toBe('approved'); expect(ok.decided_on).toBeTruthy();
  await page.click('[data-act=insOpen][data-id=i1]'); await page.click('.md [data-act=insDel]'); await expect(page.locator('#ins')).not.toContainText('Kim Teacher');
  expect(await page.evaluate(() => __files.length)).toBe(0); expect(errs).toEqual([]);
});
