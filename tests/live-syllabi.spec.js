// Syllabus approval UI against an in-memory Supabase stand-in. (Who may edit / review is covered by supabase/tests/rls_test_syllabi.sql.)
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;

const STUB = role => {
  const DB = {
    profiles: [{ id: 'u-prof', role: 'professor', full_name: 'Test Professor' }, { id: 'u-stu', role: 'student', full_name: 'Test Student' }],
    courses: [{ id: 'c1', code: 'TST-101', title: 'Test Course', credits: 3, description: 'About testing' }], terms: [{ id: 't1', code: 'T1', starts_on: '2030-03-01' }],
    offerings: [{ id: 'o1', course_id: 'c1', term_id: 't1', professor_id: 'u-prof', section: '1', capacity: 10 }],
    enrollments: [{ student_id: 'u-stu', offering_id: 'o1', status: 'enrolled' }],
    modules: [], lessons: [], lesson_progress: [], assignments: [], assessments: [], questions: [], assessment_items: [], attempts: [],
    grade_scale: [{ letter: 'A', min_score: 90 }, { letter: 'F', min_score: 0 }], syllabi: [] };
  window.__calls = []; window.__DB = DB;
  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select' }
    select() { return this } order() { return this } single() { return this } eq(c, v) { this.f.push(x => x[c] === v); return this } in(c, v) { this.f.push(x => v.includes(x[c])); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this }
    then(res, rej) { return Promise.resolve(this.run()).then(res, rej) }
    run() { const rows = DB[this.t], m = x => this.f.every(f => f(x)); window.__calls.push([this.op + ':' + this.t, this.r]);
      if (this.op === 'insert') { rows.push({ status: 'draft', ...this.r }); return { data: null, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); return { data: null, error: null } }
      return { data: rows.filter(m), error: null } }
  }
  const one = o => DB.syllabi.find(x => x.offering_id === o);
  const rpc = (name, a) => { window.__calls.push([name, a]);
    if (name === 'syllabus_due') return { data: '2030-01-18', error: null };
    if (name === 'submit_syllabus') { const s = one(a.p_offering); if (!s || !s.schedule) return { data: null, error: { code: 'GW301', message: 'incomplete' } }; s.status = 'submitted'; s.submitted_at = new Date().toISOString(); return { data: null, error: null } }
    if (name === 'review_syllabus') { const s = one(a.p_offering); if (!a.p_approve && !a.p_note) return { data: null, error: { code: 'GW301', message: 'note' } }; s.status = a.p_approve ? 'approved' : 'returned'; s.review_note = a.p_note; return { data: null, error: null } }
    return { data: null, error: null } };
  P.sb = { from: t => new Q(t), rpc: (nm, a) => Promise.resolve(rpc(nm, a)), storage: { from: () => ({}) } };
  P.me = role === 'admin' ? { role, live: true, uid: 'u-ad', name: 'Office', id: 'x' } : { role, live: true, uid: 'u-prof', name: 'Test Professor', id: 'x' };
  location.hash = role === 'admin' ? '#/syllabi' : '#/courses/o1/syllabus';
};
const open = async (page, role) => { await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB, role) };
const watch = page => { const e = []; page.on('pageerror', x => e.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) e.push(m.text()) }); page.on('dialog', d => d.accept()); return e };

test('professor: locked fields shown, draft saved, incomplete submit refused, then submitted and locked', async ({ page }) => {
  const errs = watch(page); await open(page, 'professor');
  await expect(page.locator('.tabs button.on')).toContainText('강의계획서');
  await expect(page.locator('#view')).toContainText('TST-101'); await expect(page.locator('#view')).toContainText('About testing'); await expect(page.locator('#view')).toContainText('2030');
  await page.fill('textarea[name=contact]', 'prof@example.invalid'); await page.click('[data-act=sySubmit]');
  await expect(page.locator('#toast')).toContainText('필수 항목');
  await page.fill('textarea[name=meeting_times]', 'Mon 19:00'); await page.fill('textarea[name=components]', 'Reports 100%'); await page.fill('textarea[name=late_policy]', '10%/day'); await page.fill('textarea[name=schedule]', 'W1 intro');
  await page.click('[data-act=sySubmit]');
  await expect(page.locator('textarea[name=schedule]')).toBeDisabled(); await expect(page.locator('#view')).toContainText('검토 대기');
  expect(await page.evaluate(() => __DB.syllabi[0].status)).toBe('submitted');
  expect(errs).toEqual([]);
});

test('office: review list, return needs a note, approve', async ({ page }) => {
  const errs = watch(page); await open(page, 'admin');
  await page.evaluate(() => { __DB.syllabi.push({ offering_id: 'o1', status: 'submitted', contact: 'c', meeting_times: 'm', components: 'k', assignments: '', late_policy: 'l', schedule: 's', bibliography: '', submitted_at: new Date().toISOString() }); P.render() });
  await expect(page.locator('#sy')).toContainText('TST-101'); await expect(page.locator('#sy')).toContainText('검토 대기');
  await page.click('[data-act=syOpen]'); await page.click('[data-act=syReview]:not([data-ok])');
  await expect(page.locator('#toast')).toContainText('필수 항목');
  await page.fill('#syNote', 'Add a bibliography'); await page.click('[data-act=syReview]:not([data-ok])');
  await expect.poll(() => page.evaluate(() => __DB.syllabi[0].status)).toBe('returned');
  expect(await page.evaluate(() => __DB.syllabi[0].review_note)).toBe('Add a bibliography');
  await page.evaluate(() => { __DB.syllabi[0].status = 'submitted'; P.render() });
  await page.click('[data-act=syOpen]'); await page.click('[data-act=syReview][data-ok]');
  await expect.poll(() => page.evaluate(() => __DB.syllabi[0].status)).toBe('approved');
  expect(errs).toEqual([]);
});
