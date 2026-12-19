// Phase 7 UI: professor's gradebook and final-grade submission, office finalizing and correcting, student transcript —
// against an in-memory stand-in for the Supabase client. (GPA, letters, locking and access are covered by
// supabase/tests/rls_test_gradebook.sql.)
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;

const STUB = role => {
  let n = 0; const id = () => 'gen-' + (++n);
  const DB = {
    profiles: [{ id: 'u-prof', role: 'professor', full_name: 'Test Professor' }, { id: 'u-stu', role: 'student', full_name: 'Test Student', email: 's@example.invalid' }, { id: 'u-stu2', role: 'student', full_name: 'Second Student' }],
    courses: [{ id: 'c1', code: 'TST-101', title: 'Test Course', credits: 3 }], terms: [{ id: 't1', code: 'T1' }],
    offerings: [{ id: 'o1', course_id: 'c1', term_id: 't1', professor_id: 'u-prof', section: '1', capacity: 10 }],
    enrollments: [{ student_id: 'u-stu', offering_id: 'o1', status: 'enrolled', final_letter: null }, { student_id: 'u-stu2', offering_id: 'o1', status: 'enrolled', final_letter: null }],
    modules: [], lessons: [], lesson_progress: [], assignments: [], assessments: [], questions: [], assessment_items: [], attempts: [],
    grade_scale: [{ letter: 'A', min_score: 90, points: 4, counts_gpa: true, earns_credit: true }, { letter: 'B', min_score: 80, points: 3, counts_gpa: true, earns_credit: true }, { letter: 'F', min_score: 0, points: 0, counts_gpa: true, earns_credit: false }],
    grade_weights: [{ offering_id: 'o1', kind: 'assignment', weight: 40 }], grade_submissions: [], final_drafts: [], grade_history: [] };
  window.__calls = []; window.__DB = DB;
  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select' }
    select() { return this } order() { return this } single() { return this } eq(c, v) { this.f.push(x => x[c] === v); return this } in(c, v) { this.f.push(x => v.includes(x[c])); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this } upsert(r) { this.op = 'upsert'; this.r = r; return this }
    then(res, rej) { return Promise.resolve(this.run()).then(res, rej) }
    run() { const rows = DB[this.t], m = x => this.f.every(f => f(x)); window.__calls.push([this.op + ':' + this.t, this.r]);
      if (this.op === 'insert') { rows.push({ id: id(), ...this.r }); return { data: null, error: null } }
      if (this.op === 'upsert') { const i = rows.findIndex(x => x.offering_id === this.r.offering_id && x.kind === this.r.kind); i >= 0 ? Object.assign(rows[i], this.r) : rows.push({ ...this.r }); return { data: null, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); return { data: null, error: null } }
      if (this.op === 'delete') { DB[this.t] = rows.filter(x => !m(x)); return { data: null, error: null } }
      return { data: rows.filter(m), error: null } }
  }
  const status = o => (DB.grade_submissions.find(x => x.offering_id === o) || { status: 'draft' }).status;
  const setStatus = (o, s) => { const r = DB.grade_submissions.find(x => x.offering_id === o); r ? r.status = s : DB.grade_submissions.push({ offering_id: o, status: s }) };
  const rpc = (name, a) => { window.__calls.push([name, a]);
    if (name === 'gradebook') return { data: { weights: Object.fromEntries(DB.grade_weights.map(w => [w.kind, w.weight])), students: [{ student_id: 'u-stu', components: { assignment: 85 }, total: 85 }, { student_id: 'u-stu2', components: {}, total: null }] }, error: null };
    if (name === 'init_final_drafts') { DB.final_drafts.push({ offering_id: 'o1', student_id: 'u-stu', score: 85 }); return { data: 1, error: null } }
    if (name === 'save_final_draft') { const r = DB.final_drafts.find(x => x.student_id === a.p_student); r ? r.score = a.p_score : DB.final_drafts.push({ offering_id: a.p_offering, student_id: a.p_student, score: a.p_score }); return { data: null, error: null } }
    if (name === 'submit_final_grades') { if (DB.final_drafts.length < 2) return { data: null, error: { code: 'GW201', message: 'missing' } }; setStatus(a.p_offering, 'submitted'); return { data: null, error: null } }
    if (name === 'return_final_grades') { setStatus(a.p_offering, 'draft'); return { data: null, error: null } }
    if (name === 'finalize_grades') { DB.enrollments.forEach(e => { const d = DB.final_drafts.find(x => x.student_id === e.student_id); e.final_score = d.score; e.final_letter = d.score >= 90 ? 'A' : d.score >= 80 ? 'B' : 'F' }); setStatus(a.p_offering, 'finalized'); return { data: 2, error: null } }
    if (name === 'correct_grade') { const e = DB.enrollments.find(x => x.student_id === a.p_student); DB.grade_history.push({ student_id: a.p_student, offering_id: a.p_offering, kind: 'correct', old_letter: e.final_letter, old_score: e.final_score, new_letter: 'A', new_score: a.p_score, reason: a.p_reason, changed_at: new Date().toISOString() }); e.final_score = a.p_score; e.final_letter = 'A'; return { data: null, error: null } }
    if (name === 'transcript') return { data: { student: { student_no: 'S-1', name: 'Test Student' }, cumulative: { gpa: 3.5, credits_earned: 3 }, terms: [{ term_id: 't1', code: 'T1', name: 'Term 1', gpa: 3.5, credits_earned: 3, courses: [{ code: 'TST-101', title: 'Test Course', credits: 3, score: 85, letter: 'B', points: 3, counts_gpa: true }, { code: 'TST-102', title: 'Running Course', credits: 3, score: null, letter: null }] }] }, error: null };
    if (name === 'achievement_audit') return { data: { gpa: 3.5, items: [{ code: 'MEC', name: 'Ministry Essentials', name_ko: null, level: 'certificate', total_credits: 12, counted: 3, required_total: 0, required_missing: [], gpa_ok: null, complete: false }, { code: 'ICS', name: 'Intro Christian Studies', name_ko: null, level: 'certificate', total_credits: 3, counted: 3, required_total: 0, required_missing: [], gpa_ok: null, complete: true }] }, error: null };
    if (name === 'degree_audit') return { data: { program: { code: 'PRG', name: 'Program', total_credits: 6, min_gpa: null }, credits_earned: 3, gpa: 3.5, required: [{ code: 'TST-101', done: true }], checks: { credits: false, gpa: null, required: true }, unset: ['min_gpa'], eligible: false }, error: null };
    return { data: null, error: null } };
  P.sb = { from: t => new Q(t), rpc: (nm, a) => Promise.resolve(rpc(nm, a)), storage: { from: () => ({}) } };
  P.me = role === 'student' ? { role, live: true, uid: 'u-stu', name: 'Test Student', id: 'x' } : role === 'admin' ? { role, live: true, uid: 'u-ad', name: 'Office', id: 'x' } : { role, live: true, uid: 'u-prof', name: 'Test Professor', id: 'x' };
  location.hash = role === 'student' ? '#/grades' : role === 'admin' ? '#/finals' : '#/courses/o1/gradebook';
};
const open = async (page, role) => { await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB, role) };
const watch = page => { const e = []; page.on('pageerror', x => e.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) e.push(m.text()) }); page.on('dialog', d => d.accept()); return e };
const calls = (page, name) => page.evaluate(n => window.__calls.filter(c => c[0] === n).map(c => c[1]), name);

test('student: transcript, GPA and degree progress (unset rules are flagged, not assumed)', async ({ page }) => {
  const errs = watch(page); await open(page, 'student');
  await expect(page.locator('#lg')).toContainText('3.50'); await expect(page.locator('#lg')).toContainText('TST-101'); await expect(page.locator('#lg')).toContainText('진행 중');
  await expect(page.locator('#lg')).toContainText('미충족'); await expect(page.locator('#lg')).toContainText('기준 미설정'); await expect(page.locator('#lg')).toContainText('S-1');
  await expect(page.locator('#lg')).toContainText('Ministry Essentials'); await expect(page.locator('#lg')).toContainText('신청 가능');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/gr-student-${page.viewportSize().width}.png` });
  expect(errs).toEqual([]);
});

test('professor: weights, drafts from totals, submit locks the sheet', async ({ page }) => {
  const errs = watch(page); await open(page, 'professor');
  await expect(page.locator('.tabs button.on')).toContainText('성적부'); await expect(page.locator('input[name=w_assignment]')).toHaveValue('40'); await expect(page.locator('table.t')).toContainText('85');
  await page.fill('input[name=w_midterm]', '60'); await page.click('form[data-submit=gbWeights] .btn');
  await expect.poll(() => page.evaluate(() => __DB.grade_weights.length)).toBe(2);
  await page.click('[data-act=gbInit]'); await expect(page.locator('input[name=s_u-stu]')).toHaveValue('85'); await expect(page.locator('table.t')).toContainText('B');   // letter preview from the office's scale
  await page.click('[data-act=gbSubmit]'); await expect(page.locator('#toast')).toContainText('점수가 입력되지 않은');                       // GW201 → friendly message
  await page.fill('input[name=s_u-stu2]', '92'); await page.click('[data-act=gbSubmit]');
  await expect(page.locator('input[name=s_u-stu]')).toBeDisabled(); await expect(page.locator('.card').first()).toContainText('제출됨');
  expect((await calls(page, 'submit_final_grades')).length).toBe(2);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/gr-prof-${page.viewportSize().width}.png`, fullPage: true });
  expect(errs).toEqual([]);
});

test('office: grade scale, finalize a submitted course, correct with a reason', async ({ page }) => {
  const errs = watch(page); await open(page, 'admin');
  await expect(page.locator('#lf')).toContainText('등급 구간표'); await expect(page.locator('#lf')).toContainText('≥ 90');
  await page.fill('#lf input[name=letter]', 'C'); await page.fill('#lf input[name=min]', '70'); await page.fill('#lf input[name=points]', '2'); await page.click('#lf form[data-submit=fgAddScale] .btn');
  await expect(page.locator('#lf')).toContainText('≥ 70');
  await page.evaluate(() => { __DB.grade_submissions.push({ offering_id: 'o1', status: 'submitted' }); __DB.final_drafts.push({ offering_id: 'o1', student_id: 'u-stu', score: 85 }, { offering_id: 'o1', student_id: 'u-stu2', score: 92 }); P.render() });
  await expect(page.locator('#lf')).toContainText('확정 대기'); await page.click('[data-act=fgOpen]'); await expect(page.locator('.md')).toContainText('85 → B'); await expect(page.locator('.md')).toContainText('92 → A');
  await page.click('[data-act=fgFinalize]'); await expect(page.locator('#lf')).toContainText('확정됨');
  await page.click('[data-act=fgOpen]'); await expect(page.locator('.md')).toContainText('85 · B');
  await page.fill('.md form[data-submit=fgCorrect] input[name=score]', '91'); await page.click('.md form[data-submit=fgCorrect] .btn');   // reason is required by the form
  expect((await calls(page, 'correct_grade')).length).toBe(0);
  await page.fill('.md form[data-submit=fgCorrect] input[name=reason]', 'Re-marked'); await page.click('.md form[data-submit=fgCorrect] .btn');
  await expect(page.locator('.md')).toContainText('B(85) → A(91)'); await expect(page.locator('.md')).toContainText('Re-marked');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/gr-admin-${page.viewportSize().width}.png` });
  expect(errs).toEqual([]);
});
