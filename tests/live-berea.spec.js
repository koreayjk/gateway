// Berea UI against an in-memory Supabase stand-in. (Who may see or do what is covered by supabase/tests/rls_test_berea.sql.)
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;

const STUB = role => {
  const DB = {
    bereas: [{ id: 'b1', country_code: 'MM', country_name: 'Myanmar', country_name_ko: '미얀마', name: 'Yangon', name_ko: '양곤', leader_id: 'u-lead', active: true }],
    courses: [{ id: 'c1', code: 'OT-101', title: 'Old Testament', credits: 3, is_core: true, active: true }, { id: 'c2', code: 'EL-201', title: 'Elective', credits: 3, is_core: false, active: true }],
    terms: [{ id: 't1', code: 'T1', name: 'Spring' }, { id: 't2', code: 'T2', name: 'Autumn' }],
    offerings: [{ id: 'o1', course_id: 'c1', term_id: 't1', berea_id: null, section: 'A' }], study_plan_items: [], enrollments: [] };
  window.__calls = []; window.__DB = DB;
  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select' }
    select() { return this } order() { return this } eq(c, v) { this.f.push(x => x[c] === v); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this }
    then(a, b) { return Promise.resolve(this.run()).then(a, b) }
    run() { const rows = DB[this.t] || [], m = x => this.f.every(f => f(x)); window.__calls.push([this.op + ':' + this.t, this.r]);
      if (this.op === 'insert') { rows.push({ ...this.r }); return { data: null, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); return { data: null, error: null } }
      if (this.op === 'delete') { DB[this.t] = rows.filter(x => !m(x)); return { data: null, error: null } }
      return { data: rows.filter(m), error: null } }
  }
  const rpc = (name, a) => { window.__calls.push([name, a]);
    if (name === 'berea_overview') { const plan = DB.study_plan_items.filter(p => p.student_id === 's1'), cur = DB.enrollments.filter(e => e.student_id === 's1').map(e => 'c1');
      return { data: { berea: DB.bereas[0], students: [{ student_id: 's1', student_no: 'S-1', name: 'Aung Min', name_ko: null, protected: false, email: 'a@example.invalid', credits_earned: 6, done: ['c2'], current: cur, plan }] }, error: null } }
    if (name === 'leader_enroll') { DB.enrollments.push({ student_id: a.p_student, offering_id: a.p_offering }); return { data: null, error: null } }
    return { data: null, error: null } };
  P.sb = { from: t => new Q(t), rpc: (n, a) => Promise.resolve(rpc(n, a)), storage: { from: () => ({}) } };
  P.me = role === 'student' ? { role, live: true, uid: 's1', name: 'Aung Min', id: 'x' } : { role: 'professor', live: true, uid: 'u-lead', name: 'Leader', id: 'x' };
  if (role === 'student') DB.study_plan_items.push({ student_id: 's1', course_id: 'c2', term_id: 't2' });
  location.hash = role === 'student' ? '#/grades' : '#/berea';
};
const open = async (page, role) => { await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB, role) };
const watch = page => { const e = []; page.on('pageerror', x => e.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) e.push(m.text()) }); page.on('dialog', d => d.accept()); return e };

test('leader: sees the Berea, the credit bar and core courses; plans a course and enrols a student', async ({ page }) => {
  const errs = watch(page); await open(page, 'professor');
  await expect(page.locator('#br')).toContainText('미얀마'); await expect(page.locator('#br')).toContainText('양곤 베뢰아'); await expect(page.locator('#br')).toContainText('OT-101'); await expect(page.locator('#br')).toContainText('6/24');
  await page.click('[data-act=brStudent]');
  await expect(page.locator('#brRows')).toContainText('이수');                                      // EL-201 completed
  await page.click('[data-act=brAdd][data-cid=c1]'); await expect(page.locator('select[data-cid=c1]')).toBeVisible();
  await page.selectOption('select[data-cid=c1]', 't1');
  await expect.poll(() => page.evaluate(() => __DB.study_plan_items.find(p => p.course_id === 'c1').term_id)).toBe('t1');
  await page.click('[data-act=brEnroll][data-cid=c1]');
  await expect.poll(() => page.evaluate(() => __calls.filter(c => c[0] === 'leader_enroll').map(c => c[1]))).toEqual([{ p_student: 's1', p_offering: 'o1' }]);
  await expect(page.locator('#brRows')).toContainText('수강 중');
  expect(errs).toEqual([]);
});

test('student: sees the study plan under grades', async ({ page }) => {
  const errs = watch(page); await open(page, 'student');
  await expect(page.locator('#bp')).toContainText('내 이수 계획'); await expect(page.locator('#bp')).toContainText('EL-201'); await expect(page.locator('#bp')).toContainText('Autumn');
  expect(errs).toEqual([]);
});
