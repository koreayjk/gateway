// Phase 4 UI: professor builds a course, student watches it — against an in-memory stand-in for the Supabase client.
// (RLS, open dates and the progress rules are covered by supabase/tests/rls_test_content.sql.)
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;

// role: 'professor' | 'student'. The stand-in applies the one rule the UI relies on: students only get open weeks.
const STUB = ([role, seed]) => {
  let n = 0; const id = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0'), past = new Date(Date.now() - 864e5).toISOString(), future = new Date(Date.now() + 864e5).toISOString();
  const DB = {
    profiles: [{ id: 'u-prof', role: 'professor', full_name: 'Test Professor', full_name_ko: null, email: 'prof@example.invalid' }, { id: 'u-stu', role: 'student', full_name: 'Test Student', full_name_ko: null, email: 'stu@example.invalid' }],
    courses: [{ id: 'c1', code: 'TST-101', title: 'Test Course', credits: 3 }], terms: [{ id: 't1', code: 'T1' }],
    offerings: [{ id: 'o1', course_id: 'c1', term_id: 't1', professor_id: 'u-prof', section: '1', capacity: 10 }],
    enrollments: [{ student_id: 'u-stu', offering_id: 'o1', status: 'enrolled' }],
    modules: [{ id: 'm1', offering_id: 'o1', position: 1, title: 'Week 1', opens_at: past }, { id: 'm2', offering_id: 'o1', position: 2, title: 'Week 2 secret', opens_at: future }],
    lessons: [{ id: 'l1', module_id: 'm1', position: 1, title: 'Intro video', kind: 'video', video_provider: 'vimeo', video_ref: '76979871', video_hash: 'abcdef1234', duration_sec: 600 },
      { id: 'l2', module_id: 'm1', position: 2, title: 'Reading text', kind: 'reading', body: 'Hello <b>reader</b>' },
      { id: 'l3', module_id: 'm1', position: 3, title: 'Handout', kind: 'file', file_path: 'o1/x-handout.pdf' },
      { id: 'l4', module_id: 'm2', position: 1, title: 'Hidden lesson', kind: 'video', video_provider: 'vimeo', video_ref: '11111111' }],
    lesson_progress: [], assignments: [], submissions: [], submission_grades: [] };
  Object.assign(DB, seed || {});
  window.__calls = []; window.__DB_assign = () => DB.assignments[DB.assignments.length - 1];
  const visible = (t, r) => role !== 'student' ? true : t === 'modules' ? new Date(r.opens_at) <= new Date() : t === 'lessons' ? new Date(DB.modules.find(m => m.id === r.module_id).opens_at) <= new Date() : true;
  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select' }
    select() { return this } order() { return this } eq(c, v) { this.f.push(x => x[c] === v); return this } in(c, v) { this.f.push(x => v.includes(x[c])); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this }
    then(res, rej) { return Promise.resolve(this.run()).then(res, rej) }
    run() { const rows = DB[this.t], m = x => this.f.every(f => f(x));
      if (this.op === 'insert') { if (this.t === 'lessons' && this.r.kind === 'link' && !/^https?:/i.test(this.r.link_url)) return { error: { code: '23514', message: 'check' } }; const row = { id: id(), ...this.r }; rows.push(row); return { data: row, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); return { data: null, error: null } }
      if (this.op === 'delete') { DB[this.t] = rows.filter(x => !m(x)); return { data: null, error: null } }
      return { data: rows.filter(x => m(x) && visible(this.t, x)).sort((a, b) => (a.position || 0) - (b.position || 0)), error: null } }
  }
  P.sb = { from: t => new Q(t),
    rpc: (name, a) => { window.__calls.push([name, a]); if (name === 'record_watch') { let p = DB.lesson_progress.find(x => x.lesson_id === a.p_lesson); if (!p) DB.lesson_progress.push(p = { student_id: 'u-stu', lesson_id: a.p_lesson, percent: 0, source: 'online', ranges: [] }); const len = a.p_ranges.reduce((t, r) => t + r[1] - r[0], 0); p.percent = Math.max(p.percent, Math.min(100, Math.floor(len * 100 / 600))); p.ranges = a.p_ranges; p.position_sec = a.p_position; if (p.percent >= 90) p.completed_at = 'now'; return Promise.resolve({ data: { percent: p.percent, completed: !!p.completed_at, position: a.p_position, source: 'online', ranges: p.ranges, rejected: false }, error: null }) }
      if (name === 'mark_offline_attendance') { const ids = a.p_students; DB.lesson_progress = DB.lesson_progress.filter(x => !(x.lesson_id === a.p_lesson && x.source === 'offline' && !ids.includes(x.student_id))); ids.forEach(sid => { let p = DB.lesson_progress.find(x => x.lesson_id === a.p_lesson && x.student_id === sid); if (!p) DB.lesson_progress.push(p = { student_id: sid, lesson_id: a.p_lesson, percent: 100 }); Object.assign(p, { source: 'offline', percent: 100, completed_at: 'now' }) }); return Promise.resolve({ data: ids.length, error: null }) }
      return Promise.resolve({ data: null, error: null }) },
    storage: { from: () => ({ upload: async (path) => { window.__uploads = (window.__uploads || []).concat(path); return { error: null } }, remove: async () => ({}), createSignedUrl: async path => ({ data: { signedUrl: 'https://example.invalid/signed?p=' + encodeURIComponent(path) }, error: null }) }) } };
  // a fake Vimeo player so the test can "watch"
  window.Vimeo = { Player: class { constructor() { window.__pl = this; this.h = {}; this.rate = window.__rate || 1; this.seeks = [] } on(ev, cb) { this.h[ev] = cb } getDuration() { return Promise.resolve(600) } ready() { return Promise.resolve() } getPlaybackRate() { return Promise.resolve(this.rate) } setPlaybackRate(r) { this.rate = r; return Promise.resolve(r) } setCurrentTime(t) { this.seeks.push(t); return Promise.resolve(t) } } };
  window.__opened = []; window.open = u => { window.__opened.push(u) };
  P.me = role === 'student' ? { role, live: true, uid: 'u-stu', name: 'Test Student', id: 'x' } : { role, live: true, uid: 'u-prof', name: 'Test Professor', id: 'x' };
  location.hash = '#/courses';
};
const open = async (page, role, seed) => { await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB, [role, seed]) };
const watchErrors = page => { const e = []; page.on('pageerror', x => e.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) e.push(m.text()) }); page.on('dialog', d => d.accept()); return e };

test('professor builds a week with a video, a reading, a link; bad input is refused', async ({ page }) => {
  const errs = watchErrors(page); await open(page, 'professor');
  await page.click('.cc'); await expect(page.locator('#lc')).toContainText('TST-101');
  await expect(page.locator('#lc')).toContainText('Week 2 secret');                   // the professor sees unopened weeks
  await page.click('[data-act=lcAddMod]'); await page.fill('.md input[name=title]', 'Week 3'); await page.click('.md .btn.dk');
  await expect(page.locator('#lc')).toContainText('Week 3');
  const addTo = async () => { await page.locator('[data-act=lcAddLesson]').last().click() };
  await addTo(); await page.fill('.md input[name=title]', 'Bad video'); await page.fill('.md input[name=v]', 'not a link'); await page.click('.md .btn.dk');
  await expect(page.locator('#toast')).toContainText('Vimeo'); await expect(page.locator('#lc')).not.toContainText('Bad video');
  await page.fill('.md input[name=v]', 'https://vimeo.com/123456789/0123456789ab'); await page.fill('.md input[name=title]', 'Good video'); await page.click('.md .btn.dk');
  await expect(page.locator('#lc')).toContainText('Good video'); await expect(page.locator('#lc')).toContainText('Vimeo 123456789');
  await addTo(); await page.selectOption('.md select[name=kind]', 'link'); await page.fill('.md input[name=title]', 'Bad link'); await page.fill('.md input[name=url]', 'javascript:alert(1)'); await page.click('.md .btn.dk');
  await expect(page.locator('#lc')).not.toContainText('Bad link');
  await page.fill('.md input[name=url]', 'https://example.org/x'); await page.click('.md .btn.dk'); await expect(page.locator('#lc')).toContainText('Bad link');
  await page.click('.tabs button:has-text("수강생")'); await expect(page.locator('#lc')).toContainText('Test Student');
  expect(errs).toEqual([]);
});

test('student sees only open weeks, watches a video (progress saved), reads text, opens a file', async ({ page }) => {
  const errs = watchErrors(page); await open(page, 'student');
  await expect(page.locator('#lc .cc')).toContainText('TST-101');
  await page.click('.cc'); await expect(page.locator('#lc')).toContainText('Intro video');
  await expect(page.locator('#lc')).not.toContainText('Week 2 secret'); await expect(page.locator('#lc')).not.toContainText('Hidden lesson');
  const src = await page.locator('#vm').getAttribute('src'); expect(src).toContain('player.vimeo.com/video/76979871?h=abcdef1234');
  await page.evaluate(() => { for (let t = 0; t <= 360; t++) __pl.h.timeupdate({ seconds: t }); __pl.h.pause({ seconds: 360 }) });
  await expect(page.locator('#wchip')).toHaveText('60%');
  expect(await page.evaluate(() => __calls.filter(c => c[0] === 'record_watch').pop()[1])).toMatchObject({ p_ranges: [[0, 360]], p_position: 360, p_duration: 600 });
  // skipping ahead is rolled back to the furthest watched point; the player is not allowed to go past it
  await page.evaluate(() => __pl.h.timeupdate({ seconds: 500 })); expect(await page.evaluate(() => __pl.seeks.pop())).toBe(360); await expect(page.locator('#toast')).toContainText('건너뛰어');
  // speed above 1.5x is pulled back
  await page.evaluate(async () => { __pl.rate = 2; __pl.h.playbackratechange({ playbackRate: 2 }); await new Promise(r => setTimeout(r, 50)) }); expect(await page.evaluate(() => __pl.rate)).toBe(1.5);
  await page.evaluate(() => { for (let t = 360; t <= 600; t++) __pl.h.timeupdate({ seconds: t }); __pl.h.ended({ duration: 600 }) }); await expect(page.locator('#wchip')).toHaveText('100%');
  await page.click('.les:has-text("Reading text")'); await expect(page.locator('#lc')).toContainText('Hello <b>reader</b>');   // shown as text, not HTML
  await page.click('.les:has-text("Handout")'); await page.click('[data-act=lcDownload]');
  expect(await page.evaluate(() => window.__opened)).toEqual([expect.stringContaining('signed?p=o1%2Fx-handout.pdf')]);
  expect(errs).toEqual([]);
});

const seedHw = { assignments: [{ id: 'a1', offering_id: 'o1', lesson_id: 'l1', title: 'Lecture 1 homework', due_at: new Date(Date.now() + 3 * 864e5).toISOString(), points: 10, allow_late: false, file_types: [], rubric: [], published: true, instructions: 'Write a page.' }] };
test('student: resumes where they stopped, and sees the lecture homework with a button to hand it in', async ({ page }) => {
  const errs = watchErrors(page); await open(page, 'student', { ...seedHw, lesson_progress: [{ student_id: 'u-stu', lesson_id: 'l1', percent: 21, source: 'online', ranges: [[0, 130]], position_sec: 125 }] });
  await page.click('.cc'); await expect(page.locator('#lc')).toContainText('Intro video');
  expect(await page.evaluate(() => __pl.seeks)).toEqual([125]); await expect(page.locator('#toast')).toContainText('이어 보기');
  await expect(page.locator('#wbm')).toBeVisible(); await expect(page.locator('#wbm')).toContainText('2:05');
  await expect(page.locator('#lc')).toContainText('Lecture 1 homework'); await expect(page.locator('#lc')).toContainText('미제출');
  await page.click('[data-act=laOpen][data-id=a1]'); await expect(page.locator('.md')).toContainText('Write a page.'); await expect(page.locator('.md form[data-submit=laSubmit]')).toBeVisible();
  expect(errs).toEqual([]);
});
test('student attended in person: told so, no tracking, homework still open', async ({ page }) => {
  const errs = watchErrors(page); await open(page, 'student', { ...seedHw, lesson_progress: [{ student_id: 'u-stu', lesson_id: 'l1', percent: 100, source: 'offline', completed_at: 'x' }] });
  await page.click('.cc'); await expect(page.locator('#lc')).toContainText('오프라인 수업에 출석'); await expect(page.locator('#lc .les.on')).toContainText('오프라인 출석');
  await page.waitForTimeout(300); expect(await page.evaluate(() => __calls.filter(c => c[0] === 'record_watch').length)).toBe(0);
  await expect(page.locator('[data-act=laOpen][data-id=a1]')).toBeVisible(); expect(errs).toEqual([]);
});
test('professor: marks who attended in person, and attaches homework to a lecture', async ({ page }) => {
  const errs = watchErrors(page); await open(page, 'professor', { lesson_progress: [{ student_id: 'u-stu', lesson_id: 'l1', percent: 40, source: 'online', ranges: [[0, 240]] }] });
  await page.click('.cc'); await page.locator('[data-act=lcAttend][data-l=l1]').click(); await expect(page.locator('.md')).toContainText('Test Student'); await expect(page.locator('.md')).toContainText('온라인 40%');
  await page.check('.md input[name=s]'); await page.click('.md form .btn.dk');
  expect(await page.evaluate(() => __calls.filter(c => c[0] === 'mark_offline_attendance').pop()[1])).toEqual({ p_lesson: 'l1', p_students: ['u-stu'] });
  await expect(page.locator('#lc')).toContainText('Intro video');
  await page.locator('[data-act=lcAttend][data-l=l1]').click(); await expect(page.locator('.md')).toContainText('오프라인 출석'); await expect(page.locator('.md input[name=s]')).toBeChecked(); await page.click('.md .x');
  await page.locator('[data-act=laEdit][data-lesson=l1]').click(); await expect(page.locator('.md select[name=lesson]')).toHaveValue('l1');
  await page.fill('.md input[name=title]', 'HW 1'); await page.fill('.md input[name=due]', '2030-01-01T10:00'); await page.fill('.md input[name=points]', '10'); await page.click('.md form .btn.dk');
  expect(await page.evaluate(() => __DB_assign())).toMatchObject({ title: 'HW 1', lesson_id: 'l1', offering_id: 'o1' }); expect(errs).toEqual([]);
});
test('professor: one click ticks a whole cohort for in-person attendance', async ({ page }) => {
  const errs = watchErrors(page); await open(page, 'professor', { student_records: [{ student_id: 'u-stu', cohort_id: 'k1' }], cohorts: [{ id: 'k1', number: 1, name: 'Cohort 1', name_ko: '1기' }] });
  await page.click('.cc'); await page.locator('[data-act=lcAttend][data-l=l1]').click(); await expect(page.locator('.md')).toContainText('1기 (1)');
  await expect(page.locator('.md input[name=s]')).not.toBeChecked(); await page.click('[data-act=lcAttendCoh][data-on="1"]'); await expect(page.locator('.md input[name=s]')).toBeChecked();
  await page.click('[data-act=lcAttendCoh]:not([data-on="1"])'); await expect(page.locator('.md input[name=s]')).not.toBeChecked(); await page.click('[data-act=lcAttendCoh][data-on="1"]');
  await page.click('.md form .btn.dk'); expect(await page.evaluate(() => __calls.filter(c => c[0] === 'mark_offline_attendance').pop()[1])).toEqual({ p_lesson: 'l1', p_students: ['u-stu'] }); expect(errs).toEqual([]);
});
