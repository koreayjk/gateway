// Phase 3 UI: the live "Academic structure" screen, run against an in-memory stand-in for the Supabase client.
// (Server rules — RLS, capacity, status history — are covered by supabase/tests/rls_test_academic.sql.)
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;

const STUB = () => {
  let n = 0; const id = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0');
  const DB = { programs: [], terms: [], courses: [], offerings: [], offering_meetings: [], student_records: [], student_private: [], status_history: [], enrollments: [], cohorts: [],
    profiles: [{ id: 'p-prof', role: 'professor', full_name: 'Test Professor', full_name_ko: null, email: 'prof@example.invalid', active: true },
      { id: 'p-stu', role: 'student', full_name: 'Test Student', full_name_ko: '테스트 학생', email: 'stu@example.invalid', active: true }] };
  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select' }
    select() { return this } order() { return this } eq(c, v) { this.f.push([c, v]); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this }
    maybeSingle() { this.one = true; return this }
    then(res, rej) { return Promise.resolve(this.run()).then(res, rej) }
    run() { const rows = DB[this.t], m = x => this.f.every(([c, v]) => x[c] === v);
      if (this.op === 'insert') { const row = { id: id(), active: true, section: '1', mode: 'online', status: 'enrolled', ...this.r }; rows.push(row); return { data: row, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); return { data: null, error: null } }
      if (this.op === 'delete') { DB[this.t] = rows.filter(x => !m(x)); return { data: null, error: null } }
      const out = rows.filter(m); return { data: this.one ? out[0] || null : out, error: null } }
  }
  const today = new Date().toISOString().slice(0, 10);
  const rpc = (name, a) => { if (name === 'create_student_record') { DB.student_records.push({ student_id: a.p_student, student_no: a.p_student_no, program_id: a.p_program, admitted_on: a.p_admitted_on, status: 'active' }); DB.student_private.push({ student_id: a.p_student }); DB.status_history.push({ student_id: a.p_student, from_status: null, to_status: 'active', effective_on: today, reason: 'Admitted' }) }
    if (name === 'set_student_status') { const r = DB.student_records.find(x => x.student_id === a.p_student); DB.status_history.push({ student_id: a.p_student, from_status: r.status, to_status: a.p_status, effective_on: a.p_effective_on, reason: a.p_reason }); r.status = a.p_status }
    if (name === 'enroll_student') DB.enrollments.push({ student_id: a.p_student, offering_id: a.p_offering, status: 'enrolled' });
    return Promise.resolve({ data: null, error: null }) };
  P.sb = { from: t => new Q(t), rpc };
  P.me = { role: 'admin', live: true, uid: 'p-admin', name: 'Office', id: 'admin' };
  location.hash = '#/academics/programs';   // the hashchange handler renders
};

test('live academic structure: build catalog, open an offering, create a record, enrol, change status', async ({ page }) => {
  const errs = []; page.on('pageerror', x => errs.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) errs.push(m.text()) });
  page.on('dialog', d => d.accept());
  await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' }));   // never touch a real project from tests
  await page.goto('/portal/'); await page.evaluate(STUB);
  await expect(page.locator('.top h1')).toContainText('학사 구조');
  await expect(page.locator('.demo-bar')).toContainText('실제');
  // program, term, course
  await page.click('[data-act=acForm][data-k=programs]'); await page.fill('input[name=code]', 'tp-1'); await page.fill('input[name=name]', 'Test Program'); await page.click('.md .btn.dk');
  await expect(page.locator('#acBody')).toContainText('TP-1');
  await page.click('[data-act=acTab][data-t=terms]'); await page.click('[data-act=acForm][data-k=terms]');
  await page.fill('input[name=code]', 'T-1'); await page.fill('input[name=name]', 'Test Term'); await page.fill('input[name=starts_on]', '2027-01-01'); await page.fill('input[name=ends_on]', '2027-06-01'); await page.click('.md .btn.dk');
  await expect(page.locator('#acBody')).toContainText('T-1');
  await page.click('[data-act=acTab][data-t=courses]'); await page.click('[data-act=acForm][data-k=courses]');
  await page.fill('input[name=code]', 'c-1'); await page.fill('input[name=title]', 'Test Course'); await page.fill('input[name=credits]', '3'); await page.click('.md .btn.dk');
  await expect(page.locator('#acBody')).toContainText('C-1');
  // offering with a meeting
  await page.click('[data-act=acTab][data-t=offerings]'); await page.click('[data-act=offForm]');
  await page.fill('input[name=capacity]', '5'); await page.selectOption('select[name=professor_id]', 'p-prof'); await page.click('.md .btn.dk');
  await expect(page.locator('#acBody')).toContainText('C-1-1 · T-1');
  await page.click('#acBody tr.click');
  await page.fill('.md input[name=starts_at]', '09:00'); await page.fill('.md input[name=ends_at]', '10:30'); await page.click('.md [data-submit=meetAdd] button');
  await expect(page.locator('.md')).toContainText('09:00–10:30');
  // student without a record -> record -> enrol
  await page.click('.md .x'); await page.click('[data-act=acTab][data-t=students]');
  await expect(page.locator('#acBody')).toContainText('학적이 없는 학생 계정');
  await page.click('[data-act=recForm]'); await page.fill('.md input[name=no]', 'X-001'); await page.click('.md .btn.dk');
  await expect(page.locator('#acStu')).toContainText('X-001');
  await page.click('[data-act=acTab][data-t=offerings]'); await page.click('#acBody tr.click');
  await page.click('.md [data-submit=enrollAdd] button'); await expect(page.locator('.md')).toContainText('X-001');
  await expect(page.locator('.md .chip').first()).toContainText('1/5');
  // status change shows up in the history
  await page.click('.md .x'); await page.click('[data-act=acTab][data-t=students]'); await page.click('#acStu tr.click');
  await page.selectOption('.md select[name=st]', 'leave'); await page.fill('.md input[name=why]', 'test reason'); await page.click('.md [data-submit=stuStatus] button');
  await expect(page.locator('.md')).toContainText('test reason');
  expect(errs).toEqual([]);
});

test('demo admin opening the live screen gets an explanation, not an error', async ({ page }) => {
  const errs = []; page.on('pageerror', x => errs.push(x.message));
  await page.goto('/portal/'); await page.click('[data-role=admin]'); await page.evaluate(() => { location.hash = '#/academics' });
  await expect(page.locator('.view .callout')).toContainText('실제 계정');
  expect(errs).toEqual([]);
});
