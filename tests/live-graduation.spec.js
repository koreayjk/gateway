// Graduation application UI against an in-memory Supabase stand-in. (Completion checks and access are covered by supabase/tests/rls_test_graduation.sql.)
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;

const STUB = role => {
  const DB = { programs: [{ id: 'p1', code: 'MEC', name: 'Ministry Essentials', name_ko: '사역 필수' }], graduation_applications: [], profiles: [{ id: 's1', full_name: 'Aung Min' }],
    courses: [], terms: [], offerings: [], enrollments: [], grade_scale: [] };
  window.__calls = []; window.__DB = DB;
  class Q {
    constructor(t) { this.t = t; this.f = [] } select() { return this } order() { return this } eq(c, v) { this.f.push(x => x[c] === v); return this }
    then(a, b) { return Promise.resolve({ data: (DB[this.t] || []).filter(x => this.f.every(f => f(x))), error: null }).then(a, b) } }
  const rpc = (name, a) => { window.__calls.push([name, a]);
    if (name === 'achievement_audit') return { data: { gpa: 3.5, items: [{ code: 'MEC', name: 'Ministry Essentials', name_ko: '사역 필수', level: 'certificate', total_credits: 12, counted: 12, required_missing: [], complete: true }] }, error: null };
    if (name === 'transcript') return { data: { student: { student_no: 'S-1', name: 'Aung Min' }, cumulative: { gpa: 3.5, credits_earned: 12 }, terms: [] }, error: null };
    if (name === 'degree_audit') return { data: { program: null, credits_earned: 12, gpa: 3.5, required: [], checks: {}, unset: ['program'] }, error: null };
    if (name === 'apply_graduation') { DB.graduation_applications.push({ id: 'g1', student_id: 's1', program_id: a.p_program, printed_name: a.p_printed_name, status: 'submitted', applied_at: new Date().toISOString() }); return { data: 'g1', error: null } }
    if (name === 'review_graduation') { const g = DB.graduation_applications[0]; if (a.p_status === 'rejected' && !a.p_note) return { data: null, error: { code: '22023', message: 'note' } }; g.status = a.p_status; g.note = a.p_note; return { data: null, error: null } }
    return { data: null, error: null } };
  P.sb = { from: t => new Q(t), rpc: (n, a) => Promise.resolve(rpc(n, a)), storage: { from: () => ({}) } };
  P.me = role === 'admin' ? { role, live: true, uid: 'u-ad', name: 'Office', id: 'x' } : { role: 'student', live: true, uid: 's1', name: 'Aung Min', id: 'x' };
  if (role === 'admin') DB.graduation_applications.push({ id: 'g1', student_id: 's1', program_id: 'p1', printed_name: 'Aung Min', status: 'submitted', applied_at: new Date().toISOString() });
  location.hash = role === 'admin' ? '#/graduation' : '#/grades';
};
const open = async (page, role) => { await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB, role) };
const watch = page => { const e = []; page.on('pageerror', x => e.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) e.push(m.text()) }); page.on('dialog', d => d.accept('Not enough credits')); return e };

test('student: a completed program can be applied for with an English printed name', async ({ page }) => {
  const errs = watch(page); await open(page, 'student');
  await expect(page.locator('#gd')).toContainText('이수 완료');
  await page.fill('input[name=printed_name]', 'Aung Min'); await page.click('form[data-submit=gdApply] .btn');
  await expect(page.locator('#gd')).toContainText('검토 대기'); await expect(page.locator('#gd')).toContainText('Aung Min');
  expect(await page.evaluate(() => __calls.filter(c => c[0] === 'apply_graduation').map(c => c[1]))).toEqual([{ p_program: 'p1', p_printed_name: 'Aung Min' }]);
  expect(errs).toEqual([]);
});

test('office: approve, then mark issued', async ({ page }) => {
  const errs = watch(page); await open(page, 'admin');
  await expect(page.locator('#gdo')).toContainText('Aung Min'); await expect(page.locator('#gdo')).toContainText('사역 필수');
  await page.click('[data-act=gdReview][data-s=approved]'); await expect(page.locator('#gdo')).toContainText('승인');
  await page.click('[data-act=gdReview][data-s=issued]'); await expect(page.locator('#gdo')).toContainText('발급 완료');
  expect(await page.evaluate(() => __DB.graduation_applications[0].status)).toBe('issued');
  expect(errs).toEqual([]);
});
