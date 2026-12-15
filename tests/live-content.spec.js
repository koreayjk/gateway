// Phase 4 UI: professor builds a course, student watches it — against an in-memory stand-in for the Supabase client.
// (RLS, open dates and the progress rules are covered by supabase/tests/rls_test_content.sql.)
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;

// role: 'professor' | 'student'. The stand-in applies the one rule the UI relies on: students only get open weeks.
const STUB = role => {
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
    lesson_progress: [] };
  window.__calls = [];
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
    rpc: (name, a) => { window.__calls.push([name, a]); if (name === 'record_progress') { let p = DB.lesson_progress.find(x => x.lesson_id === a.p_lesson); if (!p) DB.lesson_progress.push(p = { student_id: 'u-stu', lesson_id: a.p_lesson, percent: 0 }); p.percent = Math.max(p.percent, a.p_percent); if (p.percent >= 90) p.completed_at = 'now'; return Promise.resolve({ data: p.percent, error: null }) } return Promise.resolve({ data: null, error: null }) },
    storage: { from: () => ({ upload: async (path) => { window.__uploads = (window.__uploads || []).concat(path); return { error: null } }, remove: async () => ({}), createSignedUrl: async path => ({ data: { signedUrl: 'https://example.invalid/signed?p=' + encodeURIComponent(path) }, error: null }) }) } };
  // a fake Vimeo player so the test can "watch"
  window.Vimeo = { Player: class { constructor() { window.__pl = this; this.h = {} } on(ev, cb) { this.h[ev] = cb } } };
  window.__opened = []; window.open = u => { window.__opened.push(u) };
  P.me = role === 'student' ? { role, live: true, uid: 'u-stu', name: 'Test Student', id: 'x' } : { role, live: true, uid: 'u-prof', name: 'Test Professor', id: 'x' };
  location.hash = '#/courses';
};
const open = async (page, role) => { await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB, role) };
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
  await page.evaluate(() => window.__pl.h.timeupdate({ percent: 0.6, seconds: 360 }));
  await expect(page.locator('#wchip')).toHaveText('60%');
  expect(await page.evaluate(() => window.__calls.filter(c => c[0] === 'record_progress').length)).toBeGreaterThan(0);
  await page.evaluate(() => window.__pl.h.ended({ duration: 600 })); await expect(page.locator('#wchip')).toHaveText('100%');
  await page.click('.les:has-text("Reading text")'); await expect(page.locator('#lc')).toContainText('Hello <b>reader</b>');   // shown as text, not HTML
  await page.click('.les:has-text("Handout")'); await page.click('[data-act=lcDownload]');
  expect(await page.evaluate(() => window.__opened)).toEqual([expect.stringContaining('signed?p=o1%2Fx-handout.pdf')]);
  await page.evaluate(() => { location.hash = '#/documents' }); await expect(page.locator('.view')).toContainText('연결되지 않았습니다');
  expect(errs).toEqual([]);
});
