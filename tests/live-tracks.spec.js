// Course tracks + 4-semester plan UI against an in-memory Supabase stand-in. (Limits, grace window and weekly modules: supabase/tests/rls_test_tracks.sql.)
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;

const STUB = role => {
  const DB = { programs: [], terms: [], offerings: [{ id: 'o1', course_id: 'c1' }], offering_meetings: [], enrollments: [{ student_id: 's1', offering_id: 'o1', status: 'enrolled', final_letter: 'A' }],
    courses: [{ id: 'c1', code: 'OT', title: 'Old Testament', title_ko: '구약', credits: 3, active: true }, { id: 'c2', code: 'NT', title: 'New Testament', title_ko: '신약', credits: 3, active: true }, { id: 'c3', code: 'HOM', title: 'Homiletics', title_ko: '설교학', credits: 3, active: true }],
    cohorts: [{ id: 'k1', number: 1, name: 'Cohort 1', name_ko: '1기', active: true, track_id: 'tINT' }], student_records: [{ student_id: 's1', student_no: 'S1', cohort_id: 'k1', status: 'active' }],
    profiles: [], offering_instructors: [], bereas: [],
    tracks: [{ id: 'tINT', code: 'INT', name: 'International course', name_ko: '국제 코스', delivery: 'zoom_weekly', semesters: 4, courses_per_term: 2, weeks_per_term: 15, grace_days: 7, active: true }],
    track_plan: [{ track_id: 'tINT', semester_no: 1, course_id: 'c1', position: 1 }, { track_id: 'tINT', semester_no: 1, course_id: 'c2', position: 2 }] };
  window.__calls = []; window.__DB = DB;
  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select' }
    select() { return this } order() { return this } eq(c, v) { this.f.push([c, v]); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this }
    then(res, rej) { return Promise.resolve(this.run()).then(res, rej) }
    run() { const rows = DB[this.t] || [], m = x => this.f.every(([c, v]) => x[c] === v);
      if (this.op === 'insert') { rows.push({ ...this.r }); __calls.push(['insert:' + this.t, this.r]); return { data: null, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); __calls.push(['update:' + this.t, this.r]); return { data: null, error: null } }
      if (this.op === 'delete') { DB[this.t] = rows.filter(x => !m(x)); __calls.push(['delete:' + this.t, null]); return { data: null, error: null } }
      return { data: rows.filter(m), error: null } } }
  P.sb = { from: t => new Q(t), rpc: () => Promise.resolve({ data: null, error: null }) };
  P.me = role === 'admin' ? { role, live: true, uid: 'u-ad', name: 'Office', id: 'x' } : { role: 'student', live: true, uid: 's1', name: 'Aung Min', id: 'x' };
  location.hash = role === 'admin' ? '#/academics/tracks' : '#/grades';
};
const open = async (page, role) => { const errs = []; page.on('pageerror', x => errs.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) errs.push(m.text()) }); page.on('dialog', d => d.accept());
  await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB, role); return errs };

test('office: the track shows its semester grid and a course can be set for a slot', async ({ page }) => {
  const errs = await open(page, 'admin');
  const card = page.locator('#acBody .card').first();
  await expect(card).toContainText('국제 코스'); await expect(card).toContainText('7');
  await page.selectOption('select[data-s="2"][data-i="1"]', 'c3');
  await expect.poll(() => page.evaluate(() => __calls.filter(c => c[0] === 'insert:track_plan').map(c => c[1]))).toEqual([{ track_id: 'tINT', semester_no: 2, course_id: 'c3', position: 1 }]);
  await page.selectOption('select[data-s="1"][data-i="2"]', '');
  await expect.poll(() => page.evaluate(() => __DB.track_plan.length)).toBe(2);   // c2 removed, c3 added
  expect(errs).toEqual([]);
});

test('student: sees the courses of each semester with their status', async ({ page }) => {
  const errs = await open(page, 'student');
  const tp = page.locator('#tp'); await expect(tp).toContainText('학기별 수강 계획');
  await expect(tp).toContainText('구약'); await expect(tp).toContainText('이수'); await expect(tp).toContainText('신약'); await expect(tp).toContainText('예정');
  expect(errs).toEqual([]);
});
