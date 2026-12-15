// Phase 5 UI: professor sets and grades an assignment, student hands in and sees the released result — against an
// in-memory stand-in for the Supabase client. (Deadlines, versions, late penalty and who-sees-what are covered by
// supabase/tests/rls_test_assignments.sql.)
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;

const STUB = role => {
  let n = 0; const id = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0'), day = 864e5, iso = ms => new Date(Date.now() + ms).toISOString();
  const DB = {
    profiles: [{ id: 'u-prof', role: 'professor', full_name: 'Test Professor' }, { id: 'u-stu', role: 'student', full_name: 'Test Student', email: 's@example.invalid' }],
    courses: [{ id: 'c1', code: 'TST-101', title: 'Test Course', credits: 3 }], terms: [{ id: 't1', code: 'T1' }],
    offerings: [{ id: 'o1', course_id: 'c1', term_id: 't1', professor_id: 'u-prof', section: '1', capacity: 10 }],
    enrollments: [{ student_id: 'u-stu', offering_id: 'o1', status: 'enrolled' }], modules: [], lessons: [], lesson_progress: [],
    assignments: [
      { id: 'a1', offering_id: 'o1', title: 'Essay one', instructions: 'Write 500 words.', due_at: iso(2 * day), points: 100, allow_late: false, late_penalty_pct: null, file_types: ['pdf'], rubric: [{ criterion: 'Argument', points: 60 }], published: true },
      { id: 'a2', offering_id: 'o1', title: 'Graded and released', due_at: iso(-3 * day), points: 100, allow_late: true, late_penalty_pct: 10, file_types: [], rubric: [], published: true },
      { id: 'a3', offering_id: 'o1', title: 'Graded, not released', due_at: iso(-3 * day), points: 100, allow_late: false, late_penalty_pct: null, file_types: [], rubric: [], published: true },
      { id: 'a4', offering_id: 'o1', title: 'Teacher draft', due_at: iso(5 * day), points: 50, allow_late: false, file_types: [], rubric: [], published: false }],
    submissions: [{ id: 's2', assignment_id: 'a2', student_id: 'u-stu', version: 1, body: 'late work', submitted_at: iso(-2 * day), is_late: true, penalty_pct: 10 }, { id: 's3', assignment_id: 'a3', student_id: 'u-stu', version: 1, body: 'ok', submitted_at: iso(-4 * day), is_late: false, penalty_pct: 0 }],
    submission_grades: [{ submission_id: 's2', score: 100, final_score: 90, feedback: 'Nice, but late.', released: true }, { submission_id: 's3', score: 70, final_score: 70, feedback: 'secret', released: false }] };
  window.__calls = []; const S = role === 'student';
  const visible = (t, r) => !S ? true : t === 'assignments' ? r.published : t === 'submission_grades' ? r.released : true;
  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select' }
    select() { return this } order() { return this } eq(c, v) { this.f.push(x => x[c] === v); return this } in(c, v) { this.f.push(x => v.includes(x[c])); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this }
    then(res, rej) { return Promise.resolve(this.run()).then(res, rej) }
    run() { const rows = DB[this.t], m = x => this.f.every(f => f(x));
      if (this.op === 'insert') { const row = { id: id(), ...this.r }; rows.push(row); return { data: row, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); return { data: null, error: null } }
      if (this.op === 'delete') { DB[this.t] = rows.filter(x => !m(x)); return { data: null, error: null } }
      return { data: rows.filter(x => m(x) && visible(this.t, x)).sort((a, b) => String(a.due_at || a.version || '').localeCompare(String(b.due_at || b.version || ''))), error: null } }
  }
  const rpc = (name, a) => { window.__calls.push([name, a]);
    if (name === 'submit_assignment') { const as = DB.assignments.find(x => x.id === a.p_assignment); if (new Date(as.due_at) < new Date() && !as.allow_late) return { data: null, error: { code: 'GW001', message: 'the deadline has passed' } };
      const v = DB.submissions.filter(s => s.assignment_id === as.id && s.student_id === 'u-stu').length + 1; DB.submissions.push({ id: id(), assignment_id: as.id, student_id: 'u-stu', version: v, body: a.p_body, file_path: a.p_file_path, submitted_at: iso(0), is_late: false, penalty_pct: 0 }); return { data: 'x', error: null } }
    if (name === 'grade_submission') { const s = DB.submissions.find(x => x.id === a.p_submission), as = DB.assignments.find(x => x.id === s.assignment_id); if (a.p_score > as.points) return { data: null, error: { code: '22023', message: 'score must be between 0 and ' + as.points } };
      DB.submission_grades = DB.submission_grades.filter(g => g.submission_id !== s.id); DB.submission_grades.push({ submission_id: s.id, score: a.p_score, final_score: a.p_score, feedback: a.p_feedback, released: false }); return { data: a.p_score, error: null } }
    if (name === 'release_submissions') { const ids = DB.submissions.filter(s => s.assignment_id === a.p_assignment).map(s => s.id); let c = 0; DB.submission_grades.forEach(g => { if (ids.includes(g.submission_id)) { g.released = a.p_release; c++ } }); return { data: c, error: null } }
    return { data: null, error: null } };
  P.sb = { from: t => new Q(t), rpc: (n, a) => Promise.resolve(rpc(n, a)), storage: { from: () => ({ upload: async p => { window.__uploads = (window.__uploads || []).concat(p); return { error: null } }, remove: async () => ({}), createSignedUrl: async () => ({ data: { signedUrl: 'https://example.invalid/x' }, error: null }) }) } };
  P.me = S ? { role, live: true, uid: 'u-stu', name: 'Test Student', id: 'x' } : { role, live: true, uid: 'u-prof', name: 'Test Professor', id: 'x' };
  location.hash = S ? '#/assignments' : '#/courses/o1/assignments';
};
const open = async (page, role) => { await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB, role) };
const watch = page => { const e = []; page.on('pageerror', x => e.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) e.push(m.text()) }); page.on('dialog', d => d.accept()); return e };

test('student: sees only published work, hands in twice, sees only released grades', async ({ page }) => {
  const errs = watch(page); await open(page, 'student');
  await expect(page.locator('#la')).toContainText('Essay one'); await expect(page.locator('#la')).not.toContainText('Teacher draft');
  await expect(page.locator('#la')).toContainText('90/100');                              // released grade shows
  await expect(page.locator('#la')).not.toContainText('70/100');                          // unreleased grade does not
  await page.click('[data-id=a1]'); await expect(page.locator('.md')).toContainText('Write 500 words.'); await expect(page.locator('.md')).toContainText('Argument');
  await page.fill('.md textarea[name=body]', 'My first answer'); await page.click('.md form .btn.dk');
  await expect(page.locator('.md')).toContainText('v1'); await expect(page.locator('.md')).toContainText('My first answer');
  await page.fill('.md textarea[name=body]', 'Second answer'); await page.click('.md form .btn.dk'); await expect(page.locator('.md')).toContainText('v2');
  await page.click('.md .x'); await expect(page.locator('#la')).toContainText('v2');
  await page.click('[data-id=a2]'); await expect(page.locator('.md')).toContainText('90'); await expect(page.locator('.md')).toContainText('Nice, but late.'); await expect(page.locator('.md')).toContainText('10%');
  await page.click('.md .x'); await page.click('[data-id=a3]'); await expect(page.locator('.md')).not.toContainText('secret'); await expect(page.locator('.md')).not.toContainText('70');
  await page.evaluate(() => { location.hash = '#/dashboard' }); await expect(page.locator('#lc')).toContainText('제출할 과제');
  expect(errs).toEqual([]);
});

test('professor: creates an assignment, refuses a score above the points, grades and releases', async ({ page }) => {
  const errs = watch(page); await open(page, 'professor');
  await expect(page.locator('#lc')).toContainText('Essay one'); await expect(page.locator('#lc')).toContainText('Teacher draft');
  await page.click('[data-act=laEdit]:has-text("과제 만들기")');
  await page.fill('.md input[name=title]', 'New report'); await page.fill('.md input[name=due]', '2030-01-01T10:00'); await page.fill('.md input[name=points]', '50');
  await page.fill('.md input[name=types]', 'PDF, .docx pdf'); await page.fill('.md textarea[name=rubric]', 'Argument | 30\nStyle'); await page.check('.md input[name=published]'); await page.click('.md .btn.dk');
  await expect(page.locator('#lc')).toContainText('New report');
  const saved = await page.evaluate(() => P.sb.from('assignments').select('*').then(r => r.data.find(a => a.title === 'New report')));
  expect(saved.file_types).toEqual(['pdf', 'docx']); expect(saved.rubric).toEqual([{ criterion: 'Argument', points: 30 }, { criterion: 'Style', points: null }]); expect(saved.points).toBe(50);
  await page.click('[data-act=laGrade][data-id=a3]');
  await page.evaluate(() => document.querySelector('.md input[name=score]').removeAttribute('max'));   // the browser would stop it first; this tests the server's answer
  await page.fill('.md input[name=score]', '150'); await page.click('.md form .btn.line');
  await expect(page.locator('#toast')).toContainText('0'); await expect(page.locator('.md')).not.toContainText('150');
  await page.fill('.md input[name=score]', '80'); await page.fill('.md textarea[name=feedback]', 'Well done'); await page.click('.md form .btn.line');
  await expect(page.locator('.md')).toContainText('채점됨'); await expect(page.locator('.md')).toContainText('80');
  await page.click('[data-act=laRelease][data-on=true]'); await expect(page.locator('.md')).toContainText('공개됨');
  expect(errs).toEqual([]);
});
