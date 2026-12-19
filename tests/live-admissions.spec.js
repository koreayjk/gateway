// Phase 8b UI: the office's admissions board against an in-memory stand-in for the Supabase client.
// (Who may read or change admissions is covered by supabase/tests/rls_test_admissions.sql.)
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;
const STUB = () => {
  let n = 0; const id = () => 'gen-' + (++n), iso = ms => new Date(Date.now() + ms).toISOString();
  const DB = { profiles: [{ id: 'u-ad', role: 'admin', full_name: 'Office' }], courses: [], terms: [], programs: [], offerings: [], enrollments: [],
    applications: [{ id: 'ap1', answers: { full_name: 'Han Sora', email: 'sora@example.org', church: 'Grace', statement: 'I want to serve in missions.', agree: true } }],
    admissions: [{ id: 'a1', full_name: 'Han Sora', email: 'sora@example.org', church: 'Grace', ministry_area: 'missions', stage: 'applied', stage_on: '2026-12-01', application_id: 'ap1', created_at: iso(-2e3) },
      { id: 'a2', full_name: 'Park Jin', stage: 'inquiry', stage_on: '2026-12-02', created_at: iso(-1e3) }],
    admission_docs: [], admission_events: [{ id: 'e1', admission_id: 'a1', from_stage: null, to_stage: 'applied', changed_at: iso(-2e3) }] };
  window.__calls = []; window.__DB = DB;
  class Q { constructor(t) { this.t = t; this.f = []; this.op = 'select' }
    select() { return this } order() { return this } eq(c, v) { this.f.push(x => x[c] === v); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this }
    then(a, b) { return Promise.resolve(this.run()).then(a, b) }
    run() { const rows = DB[this.t], m = x => this.f.every(f => f(x)); window.__calls.push([this.op + ':' + this.t, this.r]);
      if (this.op === 'insert') { rows.push({ id: id(), stage: 'inquiry', stage_on: '2026-12-15', created_at: iso(0), ...this.r }); return { data: null, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); return { data: null, error: null } }
      if (this.op === 'delete') { DB[this.t] = rows.filter(x => !m(x)); return { data: null, error: null } }
      return { data: rows.filter(m).slice(), error: null } } }
  window.__files = []; const storage = { from: () => ({ upload: (p, f) => { window.__files.push(p); return Promise.resolve({ error: null }) }, remove: ps => { window.__files = window.__files.filter(x => !ps.includes(x)); return Promise.resolve({ error: null }) }, createSignedUrl: () => Promise.resolve({ data: { signedUrl: 'about:blank' }, error: null }) }) };
  P.sb = { storage, from: t => new Q(t), rpc: (nm, a) => { window.__calls.push([nm, a]); if (nm === 'move_admission') { const r = DB.admissions.find(x => x.id === a.p_id); DB.admission_events.push({ id: id(), admission_id: r.id, from_stage: r.stage, to_stage: a.p_stage, changed_at: iso(0) }); r.stage = a.p_stage } return Promise.resolve({ data: null, error: null }) } };
  P.me = { role: 'admin', live: true, uid: 'u-ad', name: 'Tester', id: 'x' }; location.hash = '#/admissions';
};
const open = async page => { await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB);  };

test('admin: board by stage, open a web application, move a stage, edit, add, delete', async ({ page }) => {
  const errs = []; page.on('pageerror', x => errs.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) errs.push(m.text()) }); page.on('dialog', d => d.accept());
  await open(page); await expect(page.locator('#adm')).toContainText('Han Sora'); await expect(page.locator('#adm')).toContainText('Park Jin');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/adm-board-${page.viewportSize().width}.png` });
  await page.click('[data-act=admOpen][data-id=a1]'); await expect(page.locator('.md')).toContainText('I want to serve in missions.'); await expect(page.locator('.md')).toContainText('지원');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/adm-card-${page.viewportSize().width}.png` });
  await page.click('.md [data-act=admMove][data-stage=interview]'); await expect(page.locator('.md')).toHaveCount(0);
  expect(await page.evaluate(() => __calls.filter(c => c[0] === 'move_admission').map(c => c[1].p_stage))).toEqual(['interview']);
  await page.click('[data-act=admOpen][data-id=a1]'); await expect(page.locator('.md')).toContainText('지원 → 면접'); await page.fill('.md textarea[name=note]', 'Call on Monday'); await page.click('.md form .btn.dk');
  expect(await page.evaluate(() => __DB.admissions[0].note)).toBe('Call on Monday');
  await page.click('[data-act=admNew]'); await page.fill('.md input[name=full_name]', 'Lee Min'); await page.click('.md form .btn.dk'); await expect(page.locator('#adm')).toContainText('Lee Min');
  await page.click('[data-act=admOpen][data-id=a2]'); await page.click('.md [data-act=admDel]'); await expect(page.locator('#adm')).not.toContainText('Park Jin'); expect(errs).toEqual([]);
});

test('admin: file a document on an applicant card, open it, delete it', async ({ page }) => {
  const errs = []; page.on('pageerror', x => errs.push(x.message)); page.on('dialog', d => d.accept());
  await open(page); await page.click('[data-act=admOpen][data-id=a1]'); await expect(page.locator('.md')).toContainText('아직 올린 서류가 없습니다');
  await page.fill('.md input[name=label]', "Pastor's recommendation");
  await page.setInputFiles('.md input[name=file]', { name: 'rec.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  await page.click('.md [data-submit=admDocAdd] .btn.dk');
  await expect(page.locator('.md')).toContainText("Pastor's recommendation"); await expect(page.locator('.md')).toContainText('rec.pdf');
  expect(await page.evaluate(() => __files.length)).toBe(1); expect(await page.evaluate(() => __files[0].startsWith('a1/'))).toBe(true);
  await page.click('.md [data-act=admDocDel]'); await expect(page.locator('.md')).toContainText('아직 올린 서류가 없습니다');
  expect(await page.evaluate(() => __files.length)).toBe(0); expect(errs).toEqual([]);
});
