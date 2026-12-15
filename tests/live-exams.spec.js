// Phase 6 UI: professor builds a question bank and an exam, grades an essay and releases results; student takes the exam
// (timer, autosave, submit) and sees released results — against an in-memory stand-in for the Supabase client.
// (Grading, the clock, freezing and who-sees-what are covered by supabase/tests/rls_test_exams.sql.)
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;

const STUB = role => {
  let n = 0; const id = () => 'gen-' + String(++n).padStart(4, '0'), day = 864e5, min = 6e4, iso = ms => new Date(Date.now() + ms).toISOString();
  const S = role === 'student';
  const DB = {
    profiles: [{ id: 'u-prof', role: 'professor', full_name: 'Test Professor' }, { id: 'u-stu', role: 'student', full_name: 'Test Student', email: 's@example.invalid' }],
    courses: [{ id: 'c1', code: 'TST-101', title: 'Test Course', credits: 3 }], terms: [{ id: 't1', code: 'T1' }],
    offerings: [{ id: 'o1', course_id: 'c1', term_id: 't1', professor_id: 'u-prof', section: '1', capacity: 10 }],
    enrollments: [{ student_id: 'u-stu', offering_id: 'o1', status: 'enrolled' }], modules: [], lessons: [], lesson_progress: [], assignments: [], submissions: [], submission_grades: [],
    questions: [
      { id: 'q1', offering_id: 'o1', type: 'mc', prompt: 'Who wrote Romans?', options: ['Peter', 'Paul', 'John'], points: 10, tags: ['nt'], created_at: '1' },
      { id: 'q2', offering_id: 'o1', type: 'essay', prompt: 'Explain grace.', options: null, points: 20, tags: [], created_at: '2' }],
    question_keys: [{ question_id: 'q1', answer: 1, partial_credit: false }],
    assessments: [
      { id: 'e1', offering_id: 'o1', kind: 'midterm', title: 'Midterm open', opens_at: iso(-day), closes_at: iso(day), time_limit_min: 30, attempts_allowed: 2, shuffle: false, release: 'none', released_at: null, published: true },
      { id: 'e2', offering_id: 'o1', kind: 'quiz', title: 'Quiz released', opens_at: iso(-5 * day), closes_at: iso(-3 * day), time_limit_min: 10, attempts_allowed: 1, shuffle: false, release: 'full', released_at: iso(-day), published: true },
      { id: 'e3', offering_id: 'o1', kind: 'quiz', title: 'Quiz hidden', opens_at: iso(-5 * day), closes_at: iso(-3 * day), time_limit_min: 10, attempts_allowed: 1, shuffle: false, release: 'none', released_at: null, published: true },
      { id: 'e4', offering_id: 'o1', kind: 'quiz', title: 'Teacher draft', opens_at: iso(-day), closes_at: iso(day), time_limit_min: 10, attempts_allowed: 1, shuffle: false, release: 'none', released_at: null, published: false }],
    assessment_items: [{ assessment_id: 'e1', question_id: 'q1', position: 1, points: 10 }, { assessment_id: 'e1', question_id: 'q2', position: 2, points: 20 }, { assessment_id: 'e2', question_id: 'q1', position: 1, points: 10 }, { assessment_id: 'e3', question_id: 'q1', position: 1, points: 10 }],
    attempts: [{ id: 'at1', assessment_id: 'e2', student_id: 'u-stu', attempt_no: 1, started_at: iso(-4 * day), deadline_at: iso(-4 * day + 10 * min), submitted_at: iso(-4 * day + 5 * min), status: 'graded', blur_count: 0 },
      { id: 'at3', assessment_id: 'e3', student_id: 'u-stu', attempt_no: 1, started_at: iso(-4 * day), deadline_at: iso(-4 * day + 10 * min), submitted_at: iso(-4 * day + 5 * min), status: 'graded', blur_count: 0 }],
    attempt_scores: [{ attempt_id: 'at1', score: 10 }, { attempt_id: 'at3', score: 7 }], answers: [] };
  window.__calls = []; window.__DB = DB;
  const visible = (t, r) => !S ? true : t === 'assessments' ? r.published : ['questions', 'question_keys', 'assessment_items', 'answers'].includes(t) ? false : t === 'attempt_scores' ? DB.assessments.find(e => e.id === DB.attempts.find(a => a.id === r.attempt_id).assessment_id).released_at && true : true;
  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select' }
    select() { return this } order() { return this } single() { return this } eq(c, v) { this.f.push(x => x[c] === v); return this } in(c, v) { this.f.push(x => v.includes(x[c])); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this } upsert(r) { this.op = 'upsert'; this.r = r; return this }
    then(res, rej) { return Promise.resolve(this.run()).then(res, rej) }
    run() { const rows = DB[this.t], m = x => this.f.every(f => f(x)); window.__calls.push([this.op + ':' + this.t, this.r]);
      if (this.op === 'insert') { const row = { id: id(), created_at: String(Date.now()), tags: [], ...this.r }; rows.push(row); return { data: row, error: null } }
      if (this.op === 'upsert') { const k = this.t === 'question_keys' ? 'question_id' : 'id', i = rows.findIndex(x => x[k] === this.r[k]); i >= 0 ? Object.assign(rows[i], this.r) : rows.push({ ...this.r }); return { data: null, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); return { data: null, error: null } }
      if (this.op === 'delete') { DB[this.t] = rows.filter(x => !m(x)); return { data: null, error: null } }
      return { data: rows.filter(x => m(x) && visible(this.t, x)), error: null } }
  }
  const items = e => DB.assessment_items.filter(i => i.assessment_id === e).sort((a, b) => a.position - b.position);
  const rpc = (name, a) => { window.__calls.push([name, a]);
    if (name === 'start_attempt') { const run = DB.attempts.find(x => x.assessment_id === a.p_assessment && x.status === 'in_progress'); if (run) return { data: run.id, error: null };
      const e = DB.assessments.find(x => x.id === a.p_assessment), k = DB.attempts.filter(x => x.assessment_id === e.id).length; if (k >= e.attempts_allowed) return { data: null, error: { code: 'GW102', message: 'no attempts left' } };
      const row = { id: id(), assessment_id: e.id, student_id: 'u-stu', attempt_no: k + 1, started_at: iso(0), deadline_at: iso(window.__limit || e.time_limit_min * min), status: 'in_progress', blur_count: 0 }; DB.attempts.push(row); return { data: row.id, error: null } }
    if (name === 'get_attempt') { const t = DB.attempts.find(x => x.id === a.p_attempt), e = DB.assessments.find(x => x.id === t.assessment_id);
      if (t.status === 'in_progress' && Date.parse(t.deadline_at) < Date.now()) { t.status = 'submitted' }
      return { data: { attempt: { id: t.id, assessment_id: e.id, title: e.title, status: t.status, started_at: t.started_at, deadline_at: t.deadline_at, server_now: iso(0), blur_count: t.blur_count },
        items: t.status !== 'in_progress' ? [] : items(e.id).map(i => { const q = DB.questions.find(x => x.id === i.question_id); return { question_id: q.id, type: q.type, prompt: q.prompt, options: q.options, points: i.points } }),
        answers: Object.fromEntries(DB.answers.filter(x => x.attempt_id === t.id).map(x => [x.question_id, x.response])) }, error: null } }
    if (name === 'save_answer') { const t = DB.attempts.find(x => x.id === a.p_attempt); if (t.status !== 'in_progress') return { data: null, error: { code: 'GW104', message: 'already submitted' } };
      if (Date.parse(t.deadline_at) < Date.now()) return { data: null, error: { code: 'GW103', message: 'time is up' } };
      const r = DB.answers.find(x => x.attempt_id === a.p_attempt && x.question_id === a.p_question); r ? r.response = a.p_response : DB.answers.push({ attempt_id: a.p_attempt, question_id: a.p_question, response: a.p_response }); if (a.p_blur > t.blur_count) t.blur_count = a.p_blur; return { data: null, error: null } }
    if (name === 'submit_attempt') { const t = DB.attempts.find(x => x.id === a.p_attempt); t.status = 'submitted'; t.submitted_at = iso(0); return { data: 'submitted', error: null } }
    if (name === 'get_attempt_result') { const t = DB.attempts.find(x => x.id === a.p_attempt), e = DB.assessments.find(x => x.id === t.assessment_id), sc = DB.attempt_scores.find(x => x.attempt_id === t.id);
      if (!e.released_at) return { data: null, error: { code: 'GW105', message: 'not released' } };
      return { data: { level: e.release, title: e.title, score: sc ? sc.score : null, total: 10, pending: !sc, ...(e.release === 'full' ? { items: [{ question_id: 'q1', type: 'mc', prompt: 'Who wrote Romans?', options: ['Peter', 'Paul', 'John'], points: 10, response: 1, correct: 1, score: 10, feedback: null }] } : {}) }, error: null } }
    if (name === 'sweep_attempts') return { data: 0, error: null };
    if (name === 'grade_answer') { const r = DB.answers.find(x => x.attempt_id === a.p_attempt && x.question_id === a.p_question); if (a.p_score > 20) return { data: null, error: { code: '22023', message: 'score must be between 0 and 20' } };
      Object.assign(r, { manual_score: a.p_score, feedback: a.p_feedback }); const t = DB.attempts.find(x => x.id === a.p_attempt); t.status = 'graded'; DB.attempt_scores.push({ attempt_id: t.id, score: a.p_score }); return { data: null, error: null } }
    if (name === 'release_assessment') { const e = DB.assessments.find(x => x.id === a.p_assessment); e.release = a.p_level; e.released_at = a.p_level === 'none' ? null : iso(0); return { data: null, error: null } }
    if (name === 'grant_extension') return { data: null, error: null };
    return { data: null, error: null } };
  P.sb = { from: t => new Q(t), rpc: (nm, a) => Promise.resolve(rpc(nm, a)), storage: { from: () => ({}) } };
  P.me = S ? { role, live: true, uid: 'u-stu', name: 'Test Student', id: 'x' } : { role, live: true, uid: 'u-prof', name: 'Test Professor', id: 'x' };
  location.hash = S ? '#/exams' : '#/courses/o1/questions';
};
const open = async (page, role, opts = {}) => { await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB, role); if (opts.limitMs) await page.evaluate(ms => { window.__limit = ms }, opts.limitMs) };
const watch = page => { const e = []; page.on('pageerror', x => e.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) e.push(m.text()) }); page.on('dialog', d => d.accept()); return e };
const calls = (page, name) => page.evaluate(n => window.__calls.filter(c => c[0] === n).map(c => c[1]), name);

test('student: sees published exams, takes one with autosave, and only sees released results', async ({ page }) => {
  const errs = watch(page); await open(page, 'student');
  await expect(page.locator('#lx')).toContainText('Midterm open'); await expect(page.locator('#lx')).not.toContainText('Teacher draft');
  await expect(page.locator('#lx')).toContainText('Quiz hidden'); await expect(page.locator('#lx')).toContainText('결과 비공개');          // submitted, not released
  await expect(page.locator('#lx .chip.ok', { hasText: /^7$/ })).toHaveCount(0);                                                                        // unreleased score is not shown
  const shot = async n => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ex-${n}-${page.viewportSize().width}.png` }) };
  await shot('list');
  // start and take
  await page.click('[data-act=exStart][data-id=e1]'); await expect(page.locator('#xt')).toBeVisible();
  await expect(page.locator('#xt-time')).toHaveText(/^(29|30):\d\d$/);
  expect(await page.locator('#xt').innerHTML()).not.toMatch(/correct|partial_credit|answer_key/);                                       // no key material in the page
  await page.locator('#xt fieldset[data-type=mc] input[value="1"]').check();
  await page.locator('#xt fieldset[data-type=essay] textarea').fill('Grace is unearned favour.'); await shot('take');
  await expect.poll(async () => (await calls(page, 'save_answer')).length, { timeout: 4000 }).toBeGreaterThanOrEqual(2);
  const saved = await calls(page, 'save_answer'); expect(saved.find(c => c.p_question === 'q1').p_response).toBe(1); expect(saved.find(c => c.p_question === 'q2').p_response).toBe('Grace is unearned favour.');
  // leaving the window is counted, never punished
  await page.evaluate(() => dispatchEvent(new Event('blur'))); await page.locator('#xt fieldset[data-type=mc] input[value="2"]').check();
  await expect.poll(async () => (await calls(page, 'save_answer')).slice(-1)[0].p_blur).toBe(1);
  // close the tab mid-exam (overlay gone, server clock keeps running): resume brings the answers back
  await page.evaluate(() => document.querySelector('#xt').remove());
  await page.evaluate(() => { location.hash = '#/dashboard' }); await page.evaluate(() => { location.hash = '#/exams' });
  await expect(page.locator('#lx [data-act=exStart][data-id=e1]')).toContainText('이어서'); await page.click('[data-act=exStart][data-id=e1]');
  await expect(page.locator('#xt fieldset[data-type=essay] textarea')).toHaveValue('Grace is unearned favour.'); await expect(page.locator('#xt fieldset[data-type=mc] input[value="2"]')).toBeChecked();
  await page.click('[data-act=exSubmit]'); await expect(page.locator('#xt')).toHaveCount(0);
  await expect(page.locator('#lx')).toContainText('제출됨'); expect((await calls(page, 'submit_attempt')).length).toBe(1);
  // released result
  await page.click('[data-act=exResult][data-id=at1]'); await expect(page.locator('.md')).toContainText('10'); await expect(page.locator('.md')).toContainText('Who wrote Romans?'); await expect(page.locator('.md')).toContainText('Paul');
  expect(errs).toEqual([]);
});

test('student: time running out submits automatically', async ({ page }) => {
  const errs = watch(page); await open(page, 'student', { limitMs: 2500 });
  await page.click('[data-act=exStart][data-id=e1]'); await expect(page.locator('#xt')).toBeVisible();
  await expect(page.locator('#xt')).toHaveCount(0, { timeout: 8000 }); await expect(page.locator('#toast')).toContainText(/자동으로 제출|automatically/);
  expect(await page.evaluate(() => window.__DB.attempts.find(a => a.assessment_id === 'e1').status)).toBe('submitted');
  expect(errs).toEqual([]);
});

test('professor: builds a question and an exam, grades an essay, releases results', async ({ page }) => {
  const errs = watch(page); await open(page, 'professor');
  await expect(page.locator('.tabs button.on')).toContainText('문제은행'); await expect(page.locator('.list')).toContainText('Who wrote Romans?');
  // add a true/false question and an accepted-answers question
  await page.click('[data-act=exQEdit]:has-text("문제 추가")'); await page.selectOption('.md select[name=type]', 'tf'); await page.fill('.md textarea[name=prompt]', 'Grace is a gift.'); await page.selectOption('.md select[name=k_tf]', 'true'); await page.click('.md form .btn.dk');
  await expect(page.locator('.list')).toContainText('Grace is a gift.');
  const keys = await page.evaluate(() => window.__DB.question_keys); expect(keys.some(k => k.answer === true)).toBe(true);
  await page.click('[data-act=exQEdit]:has-text("문제 추가")'); await page.selectOption('.md select[name=type]', 'mc'); await page.fill('.md textarea[name=prompt]', 'Pick two'); await page.fill('.md textarea[name=options]', 'A'); await page.fill('.md input[name=k_mc]', '1'); await page.click('.md form .btn.dk');
  await expect(page.locator('#toast')).toContainText(/2~12|2 to 12/);                                                                       // client-side check; server enforces too
  await page.click('.md .x');
  // edit the mc question's correct answer
  await page.click('[data-act=exQEdit][data-id=q1]'); await expect(page.locator('.md input[name=k_mc]')).toHaveValue('2'); await page.fill('.md input[name=k_mc]', '3'); await page.click('.md form .btn.dk');
  expect(await page.evaluate(() => window.__DB.question_keys.find(k => k.question_id === 'q1').answer)).toBe(2);
  // exams tab: create
  await page.click('.tabs button:has-text("시험")'); await expect(page.locator('.list')).toContainText('Midterm open');
  await page.click('[data-act=exEdit]:has-text("시험 만들기")'); await page.fill('.md input[name=title]', 'Final exam'); await page.selectOption('.md select[name=kind]', 'final');
  await page.fill('.md input[name=opens]', '2030-01-01T09:00'); await page.fill('.md input[name=closes]', '2030-01-02T09:00'); await page.fill('.md input[name=limit]', '90'); await page.fill('.md input[name=attempts]', '1'); await page.click('.md form .btn.dk');
  await expect(page.locator('.list')).toContainText('Final exam'); await expect(page.locator('.list')).toContainText('0문항');
  const fin = await page.evaluate(() => window.__DB.assessments.find(e => e.title === 'Final exam')); expect(fin.time_limit_min).toBe(90); expect(fin.published).toBe(false);
  // add a question to it
  await page.locator('.list > div', { hasText: 'Final exam' }).locator('[data-act=exItems]').click(); await page.click(`[data-act=exAdd][data-q=q2]`); await expect(page.locator('.md')).toContainText('Explain grace.');
  await page.fill('.md form[data-submit=exPoints] input[name=points]', '15'); await page.click('.md form[data-submit=exPoints] .btn:has-text("배점")');
  expect(await page.evaluate(() => window.__DB.assessment_items.find(i => i.question_id === 'q2' && i.points === 15) !== undefined)).toBe(true);
  await page.click('.md .x');
  // results of the midterm: seed a submitted attempt with an essay answer, then grade it
  await page.evaluate(() => { __DB.attempts.push({ id: 'atx', assessment_id: 'e1', student_id: 'u-stu', attempt_no: 1, status: 'submitted', blur_count: 7 }); __DB.answers.push({ attempt_id: 'atx', question_id: 'q2', response: 'Unmerited favour.' }) });
  await page.locator('.list > div', { hasText: 'Midterm open' }).locator('[data-act=exResults]').click();
  await expect(page.locator('.md')).toContainText('Unmerited favour.'); await expect(page.locator('.md')).toContainText('채점 대기');
  await page.evaluate(() => document.querySelector('.md form[data-submit=exGrade] input[name=score]').removeAttribute('max')); await page.fill('.md form[data-submit=exGrade] input[name=score]', '25'); await page.click('.md form[data-submit=exGrade] .btn'); await expect(page.locator('#toast')).toContainText(/0과 배점|between 0/);
  await page.fill('.md form[data-submit=exGrade] input[name=score]', '18'); await page.fill('.md form[data-submit=exGrade] input[name=feedback]', 'Good'); await page.click('.md form[data-submit=exGrade] .btn');
  await expect(page.locator('.md')).toContainText('채점 완료');
  expect((await calls(page, 'grade_answer')).pop()).toMatchObject({ p_score: 18, p_feedback: 'Good' });
  await page.selectOption('.md form[data-submit=exRelease] select', 'full'); await page.click('.md form[data-submit=exRelease] .btn');
  expect(await page.evaluate(() => { const e = __DB.assessments.find(x => x.id === 'e1'); return e.release + ':' + !!e.released_at })).toBe('full:true');
  await page.fill('.md form[data-submit=exExtend] input[name=min]', '15'); await page.click('.md form[data-submit=exExtend] .btn');
  expect((await calls(page, 'grant_extension')).pop()).toMatchObject({ p_extra_min: 15, p_student: 'u-stu' });
  expect(errs).toEqual([]);
});

test('professor: sidebar question bank lists courses; demo accounts keep the demo views', async ({ page }) => {
  const errs = watch(page); await open(page, 'professor'); await page.evaluate(() => { location.hash = '#/bank' });
  await expect(page.locator('#lb')).toContainText('TST-101'); await expect(page.locator('#lb a[href="#/courses/o1/exams"]')).toBeVisible();
  expect(errs).toEqual([]);
});
