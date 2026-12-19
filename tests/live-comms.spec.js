// Phase 8a UI: notices, calendar, messages and certificate requests — against an in-memory stand-in for the Supabase client.
// (Who sees what, who may write to whom, and the document workflow rules are covered by supabase/tests/rls_test_comms.sql.)
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;

const STUB = role => {
  let n = 0; const id = () => 'gen-' + (++n), day = 864e5, iso = ms => new Date(Date.now() + ms).toISOString();
  const uid = { student: 'u-stu', professor: 'u-prof', admin: 'u-ad' }[role];
  const DB = {
    profiles: [{ id: 'u-prof', role: 'professor', full_name: 'Test Professor' }, { id: 'u-stu', role: 'student', full_name: 'Test Student' }, { id: 'u-ad', role: 'admin', full_name: 'Office' }],
    cohorts: [{ id: 'k1', number: 1, name: 'Cohort 1', name_ko: '1기' }], bereas: [{ id: 'b1', country_code: 'MM', country_name: 'Myanmar', name: 'Yangon', leader_id: null }], tracks: [],
    courses: [{ id: 'c1', code: 'TST-101', title: 'Test Course', credits: 3 }], terms: [{ id: 't1', code: 'T1' }], programs: [{ id: 'p1', code: 'PRG', name: 'Program' }],
    offerings: [{ id: 'o1', course_id: 'c1', term_id: 't1', professor_id: 'u-prof', section: '1' }], enrollments: [{ student_id: 'u-stu', offering_id: 'o1', status: 'enrolled' }],
    modules: [], lessons: [], lesson_progress: [], assignments: [],
    announcements: [{ id: 'n1', title: 'Welcome week', body: 'Orientation on Monday.', audience: 'all', pinned: true, published_at: iso(-day), created_by: 'u-ad' }, { id: 'n2', title: 'Class note', body: 'Read ch. 3', audience: 'offering', offering_id: 'o1', pinned: false, published_at: iso(-2 * day), created_by: 'u-prof' }],
    announcement_reads: [], events: [{ id: 'e1', title: 'Term starts', kind: 'academic', starts_at: iso(3 * day), audience: 'all', created_by: 'u-ad', all_day: true }],
    messages: [{ id: 'm1', sender_id: 'u-prof', recipient_id: 'u-stu', subject: 'Welcome', body: 'Hi there', created_at: iso(-day), read_at: null }],
    doc_requests: [{ id: 'd0', student_id: 'u-stu', kind: 'enrollment', status: 'issued', requested_at: iso(-5 * day), issued_path: 'u-stu/old.pdf' }] };
  window.__calls = []; window.__DB = DB;
  const visible = (t, r) => t === 'announcements' && role === 'student' ? new Date(r.published_at) <= Date.now() : true;
  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select' }
    select() { return this } order() { return this } eq(c, v) { this.f.push(x => x[c] === v); return this } in(c, v) { this.f.push(x => v.includes(x[c])); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this }
    then(res, rej) { return Promise.resolve(this.run()).then(res, rej) }
    run() { const rows = DB[this.t], m = x => this.f.every(f => f(x)); window.__calls.push([this.op + ':' + this.t, this.r]);
      if (this.op === 'insert') { rows.push({ id: id(), created_by: uid, ...this.r }); return { data: null, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); return { data: null, error: null } }
      if (this.op === 'delete') { DB[this.t] = rows.filter(x => !m(x)); return { data: null, error: null } }
      return { data: rows.filter(x => m(x) && visible(this.t, x)).slice().sort((a, b) => String(b.published_at || b.created_at || a.starts_at).localeCompare(String(a.published_at || a.created_at || b.starts_at))), error: null } }
  }
  const rpc = (name, a) => { window.__calls.push([name, a]);
    if (name === 'message_contacts') return { data: DB.profiles.filter(p => p.id !== uid && (role === 'admin' || p.role === 'admin' || (role === 'student' && p.role === 'professor') || (role === 'professor' && p.role === 'student'))), error: null };
    if (name === 'send_message') { DB.messages.push({ id: id(), sender_id: uid, recipient_id: a.p_recipient, subject: a.p_subject, body: a.p_body, created_at: iso(0), read_at: null }); return { data: 'x', error: null } }
    if (name === 'mark_message_read') { const m = DB.messages.find(x => x.id === a.p_message); m.read_at = iso(0); return { data: null, error: null } }
    if (name === 'request_document') { if (DB.doc_requests.some(r => r.kind === a.p_kind && ['requested', 'processing'].includes(r.status))) return { data: null, error: { code: 'GW301', message: 'open' } }; DB.doc_requests.push({ id: id(), student_id: uid, kind: a.p_kind, note: a.p_note, status: 'requested', requested_at: iso(0) }); return { data: 'x', error: null } }
    if (name === 'handle_document_request') { const r = DB.doc_requests.find(x => x.id === a.p_id); Object.assign(r, { status: a.p_status, issued_path: a.p_file_path || r.issued_path, reject_reason: a.p_reason || null }); return { data: null, error: null } }
    return { data: null, error: null } };
  P.sb = { from: t => new Q(t), rpc: (nm, a) => Promise.resolve(rpc(nm, a)), storage: { from: () => ({ upload: async p => { window.__uploads = (window.__uploads || []).concat(p); return { error: null } }, remove: async () => ({}), createSignedUrl: async () => ({ data: { signedUrl: 'https://example.invalid/x' }, error: null }) }) } };
  P.me = { role, live: true, uid, name: 'Tester', id: 'x' };
  location.hash = role === 'admin' ? '#/comms' : '#/calendar';
};
const open = async (page, role) => { await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB, role) };
const watch = page => { const e = []; page.on('pageerror', x => e.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) e.push(m.text()) }); page.on('dialog', d => d.accept()); return e };
const shot = async (page, n) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cm-${n}-${page.viewportSize().width}.png` }) };

test('student: reads a notice (marked read), sees the calendar, reads and answers a message, requests a document', async ({ page }) => {
  const errs = watch(page); await open(page, 'student');
  await expect(page.locator('#lm')).toContainText('Welcome week'); await expect(page.locator('#lm')).toContainText('Class note'); await expect(page.locator('#lm')).not.toContainText('새 글 작성'); await expect(page.locator('[data-act=lmNewsEdit]')).toHaveCount(0);
  await shot(page, 'news');
  await page.click('[data-id=n1]'); await expect(page.locator('.md')).toContainText('Orientation on Monday.');
  expect(await page.evaluate(() => __DB.announcement_reads.length)).toBe(1); await page.click('.md .x');
  await page.click('[data-act=lmTab][data-t=events]'); await expect(page.locator('#lm')).toContainText('Term starts'); await expect(page.locator('[data-act=lmEvEdit]')).toHaveCount(0);
  await page.click('[data-act=lmTab][data-t=msg]'); await expect(page.locator('#lm')).toContainText('Welcome'); await page.click('[data-id=m1]'); await expect(page.locator('.md')).toContainText('Hi there');
  expect(await page.evaluate(() => __DB.messages[0].read_at !== null)).toBe(true);
  await page.click('[data-act=lmMsgNew][data-to=u-prof]'); await expect(page.locator('.md select[name=to]')).toHaveValue('u-prof'); await page.fill('.md textarea[name=body]', 'Thanks!'); await page.click('.md form .btn.dk');
  await expect(page.locator('#lm')).toContainText('Re: Welcome'); expect((await page.evaluate(() => __calls.filter(c => c[0] === 'send_message')))[0][1].p_recipient).toBe('u-prof');
  await page.evaluate(() => { location.hash = '#/documents' }); await expect(page.locator('#ld')).toContainText('재학증명서'); await expect(page.locator('#ld')).toContainText('내려받기');
  await page.selectOption('#ld select[name=kind]', 'transcript'); await page.fill('#ld input[name=note]', 'visa'); await page.click('#ld form .btn.dk'); await expect(page.locator('#ld')).toContainText('성적증명서'); await expect(page.locator('#ld')).toContainText('접수');
  await page.selectOption('#ld select[name=kind]', 'transcript'); await page.click('#ld form .btn.dk'); await expect(page.locator('#toast')).toContainText('이미 진행 중');
  await shot(page, 'docs'); expect(errs).toEqual([]);
});

test('professor: posts a notice and an event only for own courses', async ({ page }) => {
  const errs = watch(page); await open(page, 'professor');
  await page.click('[data-act=lmNewsEdit]'); await expect(page.locator('.md select[name=audience] option')).toHaveCount(1);
  await page.fill('.md input[name=title]', 'Quiz Friday'); await page.fill('.md textarea[name=body]', 'Bring a pen'); await page.click('.md form .btn.dk');
  await expect(page.locator('#lm')).toContainText('Quiz Friday'); const rec = await page.evaluate(() => __DB.announcements.find(a => a.title === 'Quiz Friday')); expect(rec.audience).toBe('offering'); expect(rec.offering_id).toBe('o1');
  await page.click('[data-act=lmTab][data-t=events]'); await page.click('[data-act=lmEvEdit]'); await page.fill('.md input[name=title]', 'Review'); await page.fill('.md input[name=starts]', '2031-05-01T10:00'); await page.click('.md form .btn.dk');
  await expect(page.locator('#lm')).toContainText('Review'); expect(errs).toEqual([]);
});

test('office: notices to anyone, scheduled notice, document queue (start, issue with upload, reject needs reason)', async ({ page }) => {
  const errs = watch(page); await open(page, 'admin');
  await page.click('[data-act=lmNewsEdit]'); await page.fill('.md input[name=title]', 'Holiday'); await page.fill('.md textarea[name=body]', 'Closed'); await page.selectOption('.md select[name=audience]', 'program');
  await expect(page.locator('.md [data-for=program]')).toBeVisible(); await page.fill('.md input[name=at]', '2031-01-01T09:00'); await page.click('.md form .btn.dk');
  await expect(page.locator('#lm')).toContainText('예약'); expect((await page.evaluate(() => __DB.announcements.find(a => a.title === 'Holiday'))).program_id).toBe('p1');
  await page.evaluate(() => { __DB.doc_requests.push({ id: 'd1', student_id: 'u-stu', kind: 'transcript', status: 'requested', requested_at: new Date().toISOString(), note: 'visa' }, { id: 'd2', student_id: 'u-stu', kind: 'graduation', status: 'requested', requested_at: new Date().toISOString() }) });
  await page.click('[data-act=lmTab][data-t=docs]'); await expect(page.locator('#lm')).toContainText('Test Student'); await expect(page.locator('#lm')).toContainText('visa');
  await page.click('[data-act=dcProcess][data-id=d1]'); await expect(page.locator('[data-act=dcProcess]')).toHaveCount(1);
  await page.click('[data-act=dcIssue][data-id=d1]'); await page.setInputFiles('.md input[type=file]', { name: 'transcript.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') }); await page.click('.md form .btn.dk');
  await expect.poll(() => page.evaluate(() => __DB.doc_requests.find(r => r.id === 'd1').status)).toBe('issued'); expect(await page.evaluate(() => __uploads[0])).toMatch(/^u-stu\/.+transcript\.pdf$/);
  await page.click('[data-act=dcReject][data-id=d2]'); await page.click('.md form .btn.dk'); expect((await page.evaluate(() => __calls.filter(c => c[0] === 'handle_document_request' && c[1].p_status === 'rejected'))).length).toBe(0);  // reason required by the form
  await page.fill('.md textarea[name=reason]', 'Not yet eligible'); await page.click('.md form .btn.dk'); await expect(page.locator('#lm')).toContainText('Not yet eligible');
  await shot(page, 'admin'); expect(errs).toEqual([]);
});

test('office: creates a one-page Letter transcript from the live record, with the logo', async ({ page }) => {
  const errs = watch(page); await open(page, 'admin');
  await page.evaluate(() => { __DB.student_records = [{ student_id: 'u-stu', student_no: 'S100', program_id: 'p1', cohort_id: 'k1', status: 'active', admitted_on: '2027-01-10' }]; __DB.cohorts = [{ id: 'k1', number: 1, name: 'Cohort 1', name_ko: '1기' }];
    Object.assign(__DB.enrollments[0], { final_letter: 'A', grade_points: 4 }); __DB.doc_requests.push({ id: 'd1', student_id: 'u-stu', kind: 'transcript', status: 'requested', requested_at: new Date().toISOString() }) });
  await page.click('[data-act=lmTab][data-t=docs]'); await page.click('[data-act=dcIssue][data-id=d1]'); await page.click('[data-act=dcGen]');
  const c = page.locator('#cert'); await expect(c).toContainText('OFFICIAL TRANSCRIPT'); await expect(c).toContainText('Test Student'); await expect(c).toContainText('S100'); await expect(c).toContainText('TST-101'); await expect(c).toContainText('Cohort 1'); await expect(c).toContainText('4.00');
  await expect(c.locator('img[alt="Gateway Seminary"]')).toBeVisible(); expect(await c.evaluate(e => [e.offsetWidth, e.scrollHeight])).toEqual([816, 1056]);
  await page.click('.md [data-act=dcIssue][data-id=d1]'); await expect(page.locator('.md input[type=file]')).toBeVisible(); expect(errs).toEqual([]);
});

test('office: a notice can go to a cohort or a Berea', async ({ page }) => {
  const errs = watch(page); await open(page, 'admin');
  await page.click('[data-act=lmNewsEdit]'); await page.fill('.md input[name=title]', 'Cohort news'); await page.fill('.md textarea[name=body]', 'Hello'); await page.selectOption('.md select[name=audience]', 'cohort');
  await expect(page.locator('.md [data-for=cohort]')).toBeVisible(); await expect(page.locator('.md [data-for=berea]')).toBeHidden(); await page.click('.md form .btn.dk');
  await expect.poll(() => page.evaluate(() => (__DB.announcements.find(a => a.title === 'Cohort news') || {}).cohort_id)).toBe('k1');
  await page.click('[data-act=lmNewsEdit]'); await page.fill('.md input[name=title]', 'Berea news'); await page.fill('.md textarea[name=body]', 'Hi'); await page.selectOption('.md select[name=audience]', 'berea'); await page.click('.md form .btn.dk');
  await expect.poll(() => page.evaluate(() => (__DB.announcements.find(a => a.title === 'Berea news') || {}).berea_id)).toBe('b1');
  await expect(page.locator('#lm')).toContainText('Yangon'); expect(errs).toEqual([]);
});
