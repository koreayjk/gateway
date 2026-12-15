// Live data (Supabase): the public calendar on the website and in the portal, office sign-in,
// the invitation link, and the office's calendar editor. Supabase is mocked here; the real
// policies are tested in supabase/tests/rls_test.sql.
const { test, expect, SUPABASE } = require('./fixtures');
const { open, layoutIssues, axe } = require('./helpers');

const ROWS = () => [
  { id: 'r1', title: 'Thanksgiving Holiday', note: null, translations: { ko: { title: '추수감사절 연휴' } }, starts_on: '2026-11-23', ends_on: '2026-11-27', start_time: null, kind: 'off', is_public: true },
  { id: 'r2', title: 'Live test day', note: 'From the office', translations: { ko: { title: '실시간 테스트 날' } }, starts_on: '2026-11-10', ends_on: null, start_time: null, kind: 'event', is_public: true }
];
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

// a fake but well-formed session (supabase-js only reads it)
function session() {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: 'u-office', aud: 'authenticated', role: 'authenticated', email: 'office@example.com', app_metadata: { role: 'admin' }, user_metadata: {}, created_at: '2026-12-05T00:00:00Z' };
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', exp, aud: 'authenticated' })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'refresh', user };
}

// Supabase stand-in: auth, a profile with the given role, and writable tables; records every write
async function mockSupabase(page, { rows = ROWS(), role = 'admin', tables = {}, accounts = [], inviteStatus = 200, contacts = [], myI20 = [] } = {}) {
  const writes = [];
  const s = session();
  const db = { events: rows, announcements: [], announcement_reads: [], students: [], threads: [], messages: [], doc_requests: [], student_records: [], ...tables };
  let n = 100;
  await page.route(SUPABASE + '/**', async route => {
    const req = route.request(), url = new URL(req.url()), m = req.method();
    if (url.pathname === '/auth/v1/token') return json(route, s);
    if (url.pathname === '/auth/v1/user') return json(route, s.user);
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204 });
    if (url.pathname === '/rest/v1/profiles') return json(route, [{ full_name: role === 'parent' ? 'The Lee Family' : 'Office Tester', role, lang: 'en' }]);
    if (url.pathname === '/rest/v1/rpc/account_list') return json(route, accounts);
    if (url.pathname === '/rest/v1/rpc/message_contacts') return json(route, contacts);
    if (url.pathname === '/rest/v1/rpc/my_i20') return json(route, myI20);
    // the private I-20 bucket: uploads, removals and signed links
    if (url.pathname.startsWith('/storage/v1/object/sign/i20/')) { writes.push({ table: 'sign-i20', m, path: url.pathname.slice(28) }); return json(route, { signedURL: '/object/sign/i20/' + url.pathname.slice(28) + '?token=t' }) }
    if (url.pathname.startsWith('/storage/v1/object/i20')) {
      const buf = req.postDataBuffer(); writes.push({ table: 'upload-i20', m, path: url.pathname.slice(23), size: buf ? buf.length : 0 });
      return json(route, m === 'DELETE' ? [] : { Key: 'i20/' + url.pathname.slice(23) });
    }
    // storage: uploads and signed download links for the private documents bucket
    if (url.pathname.startsWith('/storage/v1/object/sign/documents/') && m === 'GET') return route.fulfill({ status: 200, contentType: 'application/pdf', headers: { 'content-disposition': 'attachment; filename="doc.pdf"' }, body: '%PDF-1.4 stub' });
    if (url.pathname.startsWith('/storage/v1/object/sign/documents/')) { writes.push({ table: 'sign', m, path: url.pathname.slice(34) }); return json(route, { signedURL: '/object/sign/documents/' + url.pathname.slice(34) + '?token=t' }) }
    if (url.pathname.startsWith('/storage/v1/object/documents/')) {
      if (m === 'GET') return route.fulfill({ status: 200, contentType: 'application/pdf', headers: { 'content-disposition': 'attachment; filename="doc.pdf"' }, body: '%PDF-1.4 stub' });
      const buf = req.postDataBuffer(); writes.push({ table: 'upload', m, path: url.pathname.slice(29), size: buf ? buf.length : 0, pdf: !!buf && buf.includes('%PDF-') });
      return json(route, { Key: 'documents/' + url.pathname.slice(29) });
    }
    if (url.pathname === '/functions/v1/invite-user') {
      const body = req.postDataJSON();
      writes.push({ table: 'invite', m, body });
      if (inviteStatus !== 200) return json(route, { error: 'this email already has an account' }, inviteStatus);
      for (const a of db.admissions || []) if ((body.admission_ids || []).includes(a.id)) a.parent_id = 'u' + (n + 1);
      accounts.push({ id: 'u' + (++n), role: body.role, full_name: body.full_name, email: body.email, lang: body.lang, invited_at: new Date().toISOString(), last_sign_in_at: null, students: body.student_ids });
      return json(route, { user_id: 'u' + n });
    }
    const table = (url.pathname.match(/^\/rest\/v1\/(\w+)$/) || [])[1];
    if (table && db[table]) {
      const rowsOf = db[table];
      if (m === 'GET') return json(route, rowsOf);
      const body = req.postDataJSON ? req.postDataJSON() : null;
      const id = (url.searchParams.get('id') || '').replace(/^eq\./, '');
      writes.push({ table, m, id, body });
      if (m === 'POST') for (const b of Array.isArray(body) ? body : [body]) rowsOf.push({ id: 'r' + (table === 'events' ? rowsOf.length + 1 : ++n), created_at: new Date().toISOString(), read_at: null, ...b });
      // PostgREST filters on writes: col=eq.x / neq.x / is.null
      const hit = r => [...url.searchParams].every(([k, v]) => k === 'select' || k === 'on_conflict' || k === 'columns' || (v.startsWith('eq.') ? String(r[k]) === v.slice(3) : v.startsWith('neq.') ? String(r[k]) !== v.slice(4) : v === 'is.null' ? r[k] == null
        : v.startsWith('in.(') ? v.slice(4, -1).split(',').map(x => x.replace(/^"|"$/g, '')).includes(String(r[k])) : true));
      if (m === 'PATCH') rowsOf.filter(hit).forEach(r => Object.assign(r, body));
      if (m === 'DELETE') for (let i = rowsOf.length - 1; i >= 0; i--) if (hit(rowsOf[i])) rowsOf.splice(i, 1);
      // upsert: merge into the row with the same conflict columns
      const conflict = url.searchParams.get('on_conflict');
      if (m === 'POST' && conflict) {
        const cols = conflict.split(','), added = rowsOf.splice(rowsOf.length - (Array.isArray(body) ? body.length : 1));
        for (const r of added) { const same = rowsOf.find(x => cols.every(c => x[c] === r[c])); if (same) Object.assign(same, r, { id: same.id }); else rowsOf.push(r) }
      }
      return route.fulfill({ status: m === 'POST' ? 201 : 204 });
    }
    return json(route, []);
  });
  return writes;
}
async function signIn(page, email = 'office@example.com') {
  await page.locator('#signin summary').click();
  await page.fill('#siEmail', email);
  await page.fill('#siPass', 'correct horse');
  await page.locator('#signin button[type=submit]').click();
  await expect(page.locator('body')).toHaveClass(/is-live/);
}

test('website calendar shows the office’s dates from the database', async ({ page }) => {
  await mockSupabase(page);
  await open(page, 'student-life/', 'ko');
  const cal = page.locator('#cal');
  await expect(cal).toHaveAttribute('data-source', 'live');
  await cal.locator('[data-m="2026-11"]').click();
  await expect(cal.locator('td.c-off')).toHaveCount(5);
  await expect(cal.locator('.cal-list li')).toHaveCount(2);
  await expect(cal.locator('.cal-list')).toContainText('실시간 테스트 날');
  await expect(cal.locator('.cal-list')).not.toContainText('Thanksgiving Feast');   // built-in dates replaced
});

test('portal calendar shows the database dates to every visitor', async ({ page }) => {
  await mockSupabase(page);
  await open(page, 'portal/', 'en');
  await page.waitForFunction(() => S.eventsLive === true);
  await page.evaluate(() => { enter('parent'); S.calMonth = '2026-11'; go('cal') });
  await expect(page.locator('.cal p')).toHaveCount(2);
  await expect(page.locator('.cal')).toContainText('Live test day');
  await expect(page.locator('.pcal td.k-off')).toHaveCount(5);
});

test('office signs in and adds, edits and deletes a date', async ({ page }, info) => {
  const writes = await mockSupabase(page);
  const problems = await open(page, 'portal/', 'en');
  await page.locator('#signin summary').click();
  await page.fill('#siEmail', 'office@example.com');
  await page.fill('#siPass', 'correct horse');
  await page.locator('#signin button[type=submit]').click();
  await expect(page.locator('#portal')).toHaveClass(/open/);
  await expect(page.locator('body')).toHaveClass(/is-live/);
  if (info.project.name === 'desktop') await expect(page.locator('#meName')).toHaveText('Office Tester');
  await page.evaluate(() => go('cal'));
  await expect(page.locator('.live-note')).toContainText('website’s calendar');
  if (info.project.name === 'desktop') await expect(page.locator('#brandSub')).toHaveText('Office Portal');

  // add
  await page.evaluate(() => { S.calMonth = '2026-11'; render() });
  await page.getByRole('button', { name: 'Add a date' }).click();
  await page.fill('#lfTitle', 'Snow day');
  await page.fill('#lfStart', '2026-11-12');
  await page.selectOption('#lfKind', 'off');
  await page.locator('.live-form summary').click();
  await page.fill('#lfT_ko', '눈 때문에 휴교');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.cal')).toContainText('Snow day');
  const add = writes.find(w => w.table === 'events' && w.m === 'POST').body;
  expect(add).toMatchObject({ title: 'Snow day', starts_on: '2026-11-12', ends_on: null, kind: 'off', is_public: true, translations: { ko: { title: '눈 때문에 휴교', note: '' } } });
  await expect(page.locator('.pcal td.k-off')).toHaveCount(6);

  // edit
  await page.getByRole('button', { name: 'Edit Snow day' }).click();
  await expect(page.locator('#lfTitle')).toHaveValue('Snow day');
  await page.fill('#lfTitle', 'Snow day (icy roads)');
  await page.fill('#lfEnd', '2026-11-11');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#lfMsg')).toHaveText('The last day must be on or after the first day.');
  await page.fill('#lfEnd', '');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.cal')).toContainText('Snow day (icy roads)');
  expect(writes.find(w => w.table === 'events' && w.m === 'PATCH')).toMatchObject({ id: 'r3', body: { title: 'Snow day (icy roads)' } });

  // delete
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Delete Snow day (icy roads)' }).click();
  await expect(page.locator('.cal')).not.toContainText('Snow day');
  expect(writes.find(w => w.table === 'events' && w.m === 'DELETE')).toMatchObject({ id: 'r3' });
  expect(problems).toEqual([]);
});

test('an invitation link asks for a password, then signs in', async ({ page }) => {
  await mockSupabase(page);
  const s = session();
  await open(page, `portal/#access_token=${s.access_token}&refresh_token=refresh&expires_in=3600&expires_at=${s.expires_at}&token_type=bearer&type=invite`, 'en');
  await expect(page.locator('#siNew')).toBeVisible();
  await page.fill('#siNew', 'short');
  await page.fill('#siNew2', 'short');
  await page.getByRole('button', { name: 'Save and sign in' }).click();
  await expect(page.locator('#siMsg')).toHaveText('Use at least 8 characters.');
  await page.fill('#siNew', 'a good password');
  await page.fill('#siNew2', 'a good password');
  await page.getByRole('button', { name: 'Save and sign in' }).click();
  await expect(page.locator('body')).toHaveClass(/is-live/);
  expect(page.url()).not.toContain('access_token');
});

test('a signed-in account the office never set up sees nothing', async ({ page }) => {
  await mockSupabase(page);
  await page.route(SUPABASE + '/rest/v1/profiles**', r => json(r, []));  // registered later, so it wins
  await open(page, 'portal/', 'en');
  await page.locator('#signin summary').click();
  await page.fill('#siEmail', 'stranger@example.com');
  await page.fill('#siPass', 'whatever123');
  await page.locator('#signin button[type=submit]').click();
  await expect(page.locator('#siMsg')).toContainText('hasn’t been set up');
  await expect(page.locator('#portal')).not.toHaveClass(/open/);
});

test('an expired link explains how to get a new one', async ({ page }) => {
  await mockSupabase(page);
  await open(page, 'portal/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', 'en');
  await expect(page.locator('#siMsg')).toContainText('Forgot your password?');
  await expect(page.locator('#siEmail')).toBeFocused();
  expect(page.url()).not.toContain('error');
});

test('office publishes a notice and deletes it', async ({ page }, info) => {
  const writes = await mockSupabase(page);
  const problems = await open(page, 'portal/', 'en');
  await signIn(page);
  await expect(page.locator('#ptitle')).toHaveText('Post a Notice');
  await page.fill('#anT', 'Picture retakes Monday');
  await page.fill('#anB', 'Retakes are in the gym from 9 AM.');
  await page.selectOption('#anA', 'upper');
  await page.selectOption('#anC', 'event');
  await page.getByRole('button', { name: 'Publish notice' }).click();
  await expect(page.locator('.ann h3', { hasText: 'Picture retakes Monday' })).toBeVisible();
  expect(writes.find(w => w.table === 'announcements' && w.m === 'POST').body).toMatchObject({ author_id: 'u-office', title: 'Picture retakes Monday', audience: 'upper', category: 'event', translations: {} });
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Delete Picture retakes Monday' }).click();
  await expect(page.locator('.ann h3', { hasText: 'Picture retakes Monday' })).toHaveCount(0);
  expect(writes.some(w => w.table === 'announcements' && w.m === 'DELETE')).toBe(true);
  expect(problems).toEqual([]);
});

test('a parent sees new notices in their language and reading marks them read', async ({ page }) => {
  const anns = [
    { id: 'a1', author_id: 'u-office', title: 'Spirit Week', body: 'Wear black and gold on Friday.', translations: { ko: { title: '스피릿 위크', body: '금요일에는 검정과 금색 옷을 입어요.' } }, audience: 'all', category: 'community', created_at: '2026-12-04T15:00:00Z', author: { full_name: 'Front Office' } },
    { id: 'a2', author_id: 'u-office', title: 'Snow schedule', body: 'Late start at 10 AM.', translations: {}, audience: 'all', category: 'urgent', created_at: '2026-12-03T15:00:00Z', author: { full_name: 'Front Office' } }
  ];
  const writes = await mockSupabase(page, { role: 'parent', tables: { announcements: anns } });
  await open(page, 'portal/', 'ko');
  await signIn(page, 'family@example.com');
  await expect(page.locator('.ann .new')).toHaveCount(2);              // still marked New while you read them
  await expect(page.locator('.ann h3').first()).toHaveText('스피릿 위크');
  await expect(page.locator('.ann h3').nth(1)).toHaveText('Snow schedule');   // no translation: shown as written
  await expect(page.locator('#pnav .ct')).toHaveCount(0);
  const read = writes.find(w => w.table === 'announcement_reads');
  expect(read.body.map(r => r.announcement_id).sort()).toEqual(['a1', 'a2']);
  await expect(page.locator('.p-top .sbtn.pri')).toHaveText('로그아웃');
});

test('office adds a student and invites the parent', async ({ page }, info) => {
  const accounts = [{ id: 'u-office', role: 'admin', full_name: 'Office Tester', email: 'office@example.com', lang: 'en', invited_at: '2026-12-01T00:00:00Z', last_sign_in_at: '2026-12-05T00:00:00Z', students: [] }];
  const writes = await mockSupabase(page, { accounts });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page);
  await expect(page.locator(info.project.name === 'desktop' ? '#pnav' : '#mtab')).toContainText('Students');
  await page.evaluate(() => go('roster'));
  await expect(page.locator('#ptitle')).toHaveText('Students');
  await expect(page.locator('#pbody .empty')).toBeVisible();
  await page.getByRole('button', { name: 'Add student' }).click();
  await page.fill('#lsFirst', 'Demo');
  await page.fill('#lsLast', 'Student');
  await page.selectOption('#lsGrade', '7');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#pbody .acct')).toContainText('Demo Student');
  expect(writes.find(w => w.table === 'students' && w.m === 'POST').body).toMatchObject({ first_name: 'Demo', last_name: 'Student', grade: 7, division: 'middle' });

  await page.evaluate(() => go('accts'));
  await expect(page.locator('#ptitle')).toHaveText('Accounts & invitations');
  await page.fill('#invName', 'Demo Parent');
  await page.fill('#invEmail', 'office@example.com');
  await page.locator('#invKids input').check();
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.locator('#invErr')).toContainText('already has an account');   // caught before calling the server
  expect(writes.some(w => w.table === 'invite')).toBe(false);
  await page.fill('#invEmail', 'Demo.Parent@example.com');
  await page.selectOption('#invLang', 'ko');
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.locator('#toast')).toContainText('demo.parent@example.com');
  const sid = await page.evaluate(() => LIVE.students[0].id);
  expect(writes.find(w => w.table === 'invite').body).toEqual({ email: 'demo.parent@example.com', full_name: 'Demo Parent', role: 'parent', lang: 'ko', student_ids: [sid] });
  const row = page.locator('#pbody .acct', { hasText: 'Demo Parent' });
  await expect(row).toContainText('Invited');
  await expect(row).toContainText('Demo Student');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await page.evaluate(() => go('roster'));
  await expect(page.locator('#pbody .acct')).toContainText('Parents: Demo Parent');
  expect(problems).toEqual([]);
});

test('an invitation to an address that already has an account says so', async ({ page }) => {
  await mockSupabase(page, { inviteStatus: 409 });
  await open(page, 'portal/', 'en');
  await signIn(page);
  await page.evaluate(() => go('accts'));
  await page.fill('#invName', 'Demo Teacher');
  await page.fill('#invEmail', 'teacher@example.com');
  await page.selectOption('#invRole', 'teacher');
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.locator('#invErr')).toContainText('already has an account');
});

// conversations: a parent and a teacher about one student; the mock session's user id is u-office
const STU = 's-1', TEACHER = 'u-teacher';
test('a parent reads a teacher’s message, replies and starts a conversation with the office', async ({ page }, info) => {
  const threads = [{ id: 't-1', student_id: STU, parent_id: 'u-office', teacher_id: TEACHER, created_at: '2026-12-01T10:00:00Z',
    student: { first_name: 'Demo', last_name: 'Student' }, parent: { full_name: 'The Lee Family' }, teacher: { full_name: 'Mrs. Demo Teacher', role: 'teacher' } }];
  const messages = [{ id: 'm-1', thread_id: 't-1', sender_id: TEACHER, body: 'Demo’s essay was excellent this week.', created_at: '2026-12-04T15:00:00Z', read_at: null }];
  const contacts = [
    { student_id: STU, student_name: 'Demo Student', person_id: 'u-front', person_name: 'Demo Office', person_role: 'admin', person_tag: 'teacher' },
    { student_id: STU, student_name: 'Demo Student', person_id: TEACHER, person_name: 'Mrs. Demo Teacher', person_role: 'teacher', person_tag: 'homeroom' }];
  const writes = await mockSupabase(page, { role: 'parent', tables: { threads, messages }, contacts });
  const problems = await open(page, 'portal/', 'ko');
  await signIn(page, 'lee.family@example.com');
  await expect(page.locator(info.project.name === 'desktop' ? '#pnav' : '#mtab')).toContainText('1');
  await page.evaluate(() => go('msg'));
  await expect(page.locator('#ptitle')).toHaveText('메시지');
  await expect(page.locator('.conv-h')).toContainText('Mrs. Demo Teacher');
  await expect(page.locator('.conv-h')).toContainText('Demo Student 관련');
  await expect(page.locator('.conv-h')).toContainText('담임 · Demo Student 관련');
  await expect(page.locator('.conv-b')).toContainText('excellent this week');
  // opening the thread marks the teacher's message read
  await expect.poll(() => writes.some(w => w.table === 'messages' && w.m === 'PATCH')).toBe(true);
  expect(messages[0].read_at).toBeTruthy();
  await expect(page.locator('.th .dot')).toHaveCount(0);
  // reply
  await page.fill('#mIn', 'Thank you!');
  await page.locator('.conv-f button').click();
  await expect(page.locator('.bub.me')).toContainText('Thank you!');
  expect(writes.find(w => w.table === 'messages' && w.m === 'POST').body).toMatchObject({ thread_id: 't-1', sender_id: 'u-office', body: 'Thank you!' });
  // only contacts without a conversation are offered; start one with the office
  await expect(page.locator('#lmTo option')).toHaveCount(1);
  await expect(page.locator('#lmTo')).toContainText('Demo Office');
  await expect(page.locator('#lmTo')).toContainText('(행정실 · 교사)');   // office staff who also teach the child
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await page.locator('.live-start button').click();
  await expect(page.locator('.conv-h')).toContainText('Demo Office');
  const th = writes.find(w => w.table === 'threads' && w.m === 'POST').body;
  expect(th).toMatchObject({ student_id: STU, parent_id: 'u-office', teacher_id: 'u-front' });
  await expect(page.locator('.conv-h')).toContainText('Demo Office');
  await expect(page.locator('.live-start')).toHaveCount(0);
  await page.fill('#mIn', 'Is the bus running tomorrow?');
  await page.keyboard.press('Enter');
  await expect(page.locator('.bub.me')).toContainText('bus running');
  expect(problems).toEqual([]);
});

test('a teacher without classes or conversations sees an explanation', async ({ page }) => {
  await mockSupabase(page, { role: 'teacher' });
  await open(page, 'portal/', 'en');
  await signIn(page, 'teacher@example.com');
  await page.evaluate(() => go('msg'));
  await expect(page.locator('#pbody .empty')).toContainText('No conversations yet');
});

// grades & attendance
const KID = { id: 's-1', first_name: 'Demo', last_name: 'Student', grade: 10, student_code: null, dob: null, entered_on: null, is_international: false };
test('office sets up a class, grades it and takes attendance', async ({ page }, info) => {
  const accounts = [
    { id: 'u-office', role: 'admin', full_name: 'Office Tester', email: 'office@example.com', lang: 'en', invited_at: '2026-12-01T00:00:00Z', last_sign_in_at: '2026-12-05T00:00:00Z', students: [] },
    { id: 'u-teacher', role: 'teacher', full_name: 'Mrs. Demo Teacher', email: 'teacher@example.com', lang: 'en', invited_at: '2026-12-01T00:00:00Z', last_sign_in_at: null, students: [] }];
  const tables = { students: [KID, { ...KID, id: 's-2', first_name: 'Sample', last_name: 'Child' }], classes: [], enrollments: [], grades: [], attendance: [] };
  const writes = await mockSupabase(page, { accounts, tables });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page);
  await page.evaluate(() => go('gb'));
  await expect(page.locator('#pbody .empty')).toContainText('Create one under Classes');
  // a class with a teacher and one student
  await page.evaluate(() => go('classes'));
  await expect(page.locator('#ptitle')).toHaveText('Classes');
  await page.getByRole('button', { name: 'Add class' }).click();
  await page.fill('#lcName', 'English II');
  await page.fill('#lcPeriod', '2');
  await page.selectOption('#lcTeacher', 'u-teacher');
  await page.locator('#lcKids input[value="s-1"]').check();
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#pbody .acct')).toContainText('English II · Period 2');
  await expect(page.locator('#pbody .acct')).toContainText('Mrs. Demo Teacher');
  const cls = writes.find(w => w.table === 'classes' && w.m === 'POST').body;
  expect(cls).toMatchObject({ name: 'English II', division: 'upper', period: 2, teacher_id: 'u-teacher' });
  expect(writes.find(w => w.table === 'enrollments' && w.m === 'POST').body).toEqual([{ student_id: 's-1', class_id: cls.id }]);
  // gradebook: a major and a daily grade -> 60/40
  await page.evaluate(() => go('gb'));
  await page.fill('#gbNew', 'Unit test'); await page.getByRole('button', { name: 'Add assignment' }).click();
  await page.fill('#gbNew', 'Homework'); await page.selectOption('#gbKind', 'daily'); await page.getByRole('button', { name: 'Add assignment' }).click();
  await page.getByLabel('Demo Student — Unit test').fill('90');
  await page.getByLabel('Demo Student — Homework').fill('70');
  await expect(page.locator('#gbavg-s-1')).toHaveText('82% · B');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await page.getByRole('button', { name: 'Save grades' }).click();
  await expect(page.locator('#gbDirty')).toBeHidden();
  const g = writes.filter(w => w.table === 'grades' && w.m === 'POST').at(-1).body;
  expect(g).toEqual(expect.arrayContaining([expect.objectContaining({ student_id: 's-1', class_id: cls.id, label: 'Unit test', kind: 'major', score: 90 }), expect.objectContaining({ label: 'Homework', kind: 'daily', score: 70 })]));
  await expect(page.locator('#gbavg-s-1')).toHaveText('82% · B');
  // attendance
  await page.evaluate(() => go('att'));
  await page.locator('label.s-tardy').click();
  await page.getByRole('button', { name: 'Save attendance' }).click();
  await expect(page.locator('.tag.green')).toBeVisible();
  expect(writes.find(w => w.table === 'attendance' && w.m === 'POST').body).toEqual([expect.objectContaining({ student_id: 's-1', status: 'tardy', recorded_by: 'u-office' })]);
  problems.push(...await layoutIssues(page, '#portal'));
  expect(problems).toEqual([]);
});

test('a parent sees grades, the weighted average and attendance', async ({ page }, info) => {
  const term = await (async () => { const d = new Date(); return d.getMonth() >= 7 ? `Fall ${d.getFullYear()}` : `Spring ${d.getFullYear()}` })();
  const d0 = new Date(); const day = n => { const d = new Date(d0); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) };
  const tables = {
    students: [KID],
    classes: [{ id: 'c-1', name: 'English II', division: 'upper', period: 2, teacher_id: 'u-teacher', teacher: { full_name: 'Mrs. Demo Teacher' } }],
    enrollments: [{ student_id: 's-1', class_id: 'c-1' }],
    grades: [{ id: 'g1', student_id: 's-1', class_id: 'c-1', term, label: 'Unit test', score: 95, kind: 'major' }, { id: 'g2', student_id: 's-1', class_id: 'c-1', term, label: 'Homework', score: 60, kind: 'daily' }],
    attendance: [{ id: 'a1', student_id: 's-1', date: day(2), status: 'present' }, { id: 'a2', student_id: 's-1', date: day(1), status: 'tardy' }, { id: 'a3', student_id: 's-1', date: day(0), status: 'absent' }]
  };
  await mockSupabase(page, { role: 'parent', tables });
  const problems = await open(page, 'portal/', 'ko');
  await signIn(page, 'lee.family@example.com');
  await page.evaluate(() => go('acad'));
  await expect(page.locator('#ptitle')).toHaveText('학업');
  const row = page.locator('.acadt tr', { hasText: 'English II' });
  await expect(row).toContainText('81%');           // 95 × 0.6 + 60 × 0.4
  await expect(row.locator('.grade')).toHaveText('B');
  await expect(row).toContainText('Mrs. Demo Teacher');
  await row.locator('summary').click();
  await expect(row.locator('.live-asg')).toContainText('Homework · 일일 평가');
  await expect(page.locator('.kpi').first().locator('b')).toHaveText('2');
  await expect(page.locator('.kpi').nth(1).locator('b')).toHaveText('1 · 1');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  expect(problems).toEqual([]);
});

// document requests
test('a parent requests a document and downloads it when ready', async ({ page }, info) => {
  const doc_requests = [{ id: 'd-ready', student_id: 's-1', requested_by: 'u-office', type: 'enrollment', purpose: 'Visa', copies: 1, language: 'en', delivery: 'digital', note: null, status: 'ready', reject_reason: null, file_path: 's-1/d-ready.pdf', created_at: '2026-12-01T10:00:00Z' },
    { id: 'd-no', student_id: 's-1', requested_by: 'u-office', type: 'i20', purpose: null, copies: 1, language: 'en', delivery: 'digital', note: null, status: 'rejected', reject_reason: 'Not an F-1 student', file_path: null, created_at: '2026-12-02T10:00:00Z' }];
  const writes = await mockSupabase(page, { role: 'parent', tables: { students: [{ ...KID, student_code: 'DEMO-1' }], doc_requests } });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page, 'lee.family@example.com');
  await page.evaluate(() => go('doc'));
  await expect(page.locator('#ptitle')).toHaveText('Documents & Certificates');
  await expect(page.locator('.req', { hasText: 'I-20' })).toContainText('Reason: Not an F-1 student');
  await page.selectOption('#rqType', 'transcript');
  await page.fill('#rqPurpose', 'College application');
  await page.selectOption('#rqCopies', '2');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await page.getByRole('button', { name: 'Submit request' }).click();
  await expect(page.locator('#toast')).toContainText('the office will review it');
  expect(writes.find(w => w.table === 'doc_requests' && w.m === 'POST').body).toMatchObject({ student_id: 's-1', requested_by: 'u-office', type: 'transcript', purpose: 'College application', copies: 2, language: 'en', delivery: 'digital' });
  await expect(page.locator('.req', { hasText: 'Official Transcript' }).locator('.tag')).toHaveText('Submitted');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.req', { hasText: 'Enrollment' }).getByRole('button', { name: 'Download' }).click()]);
  expect(dl.url()).toContain('/storage/v1/object/sign/documents/s-1/d-ready.pdf');
  expect(dl.url()).toContain('download=DEMO-1-enrollment.pdf');
  expect(problems).toEqual([]);
});

test('the office issues a PDF from the record and rejects with a reason', async ({ page }, info) => {
  const doc_requests = [
    { id: 'd-1', student_id: 's-1', requested_by: 'u-parent', type: 'enrollment', purpose: 'Visa', copies: 1, language: 'en_ko', delivery: 'digital', note: 'Please hurry', status: 'submitted', reject_reason: null, file_path: null, created_at: '2026-12-03T10:00:00Z', requester: { full_name: 'The Lee Family' } },
    { id: 'd-2', student_id: 's-1', requested_by: 'u-parent', type: 'i20', purpose: null, copies: 1, language: 'en', delivery: 'digital', note: null, status: 'submitted', reject_reason: null, file_path: null, created_at: '2026-12-04T10:00:00Z', requester: { full_name: 'The Lee Family' } }];
  const writes = await mockSupabase(page, { tables: { students: [{ ...KID, student_code: 'DEMO-1', dob: '2011-03-14', entered_on: '2024-08-15' }], doc_requests } });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page);
  await expect(page.locator(info.project.name === 'desktop' ? '#pnav' : '#mtab')).toContainText('2');
  await page.evaluate(() => go('doc'));
  await expect(page.locator('#ptitle')).toHaveText('Document Requests');
  const first = page.locator('.req', { hasText: 'Enrollment Verification' });
  await expect(first).toContainText('requested by The Lee Family');
  await expect(first).toContainText('English + Korean translation');
  await expect(first).toContainText('Please hurry');
  // the letter is built from the live record
  const c = await page.evaluate(() => liveDocContent(LIVE.docs.find(r => r.id === 'd-1')));
  expect(c.body.flat().map(x => x.t).join('')).toContain('Demo Student (Date of Birth: March 14, 2011; Student ID: DEMO-1) is currently enrolled as a student in Grade 10');
  expect(c.signer).toBe('Office Tester');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  page.once('dialog', d => d.accept());
  await first.getByRole('button', { name: 'Issue PDF' }).click();
  await expect(page.locator('#toast')).toContainText('Issued');
  const up = writes.find(w => w.table === 'upload');
  expect(up.path).toBe('s-1/d-1.pdf');
  expect(up.pdf).toBe(true);           // a real PDF (supabase-js sends it as multipart form data)
  const patches = writes.filter(w => w.table === 'doc_requests' && w.m === 'PATCH').map(w => w.body);
  expect(patches).toEqual([{ status: 'in_review' }, { status: 'ready', file_path: 's-1/d-1.pdf' }]);
  // reject the other one with a reason
  const second = page.locator('.req', { hasText: 'I-20' });
  await second.getByRole('button', { name: 'Reject' }).click();
  await page.fill('#rj-d-2', 'Not an F-1 student');
  await second.getByRole('button', { name: 'Reject' }).click();
  await expect(page.locator('#toast')).toContainText('rejected');
  expect(writes.filter(w => w.table === 'doc_requests' && w.m === 'PATCH').at(-1).body).toEqual({ status: 'rejected', reject_reason: 'Not an F-1 student' });
  await expect(page.locator('.box').first()).toContainText('No open requests');
  expect(problems).toEqual([]);
});

// tuition & billing
const FAMILY = () => ({
  students: [{ ...KID, student_code: 'DEMO-1' }, { ...KID, id: 's-2', first_name: 'Little', grade: 4, student_code: 'DEMO-2' }],
  tuition_accounts: [{ student_id: 's-1', school_year: 2026, plan: 'I', classes: 1, schedule: 'm10', starts_on: null, sibling_discount: true, discounts: [] },
    { student_id: 's-2', school_year: 2026, plan: 'I', classes: 1, schedule: 'm10', starts_on: null, sibling_discount: true, discounts: [] }],
  // the older child is paid through November (registration + Aug–Nov); the younger one has paid nothing
  payments: [{ id: 'p-1', student_id: 's-1', school_year: 2026, paid_on: '2026-06-20', amount: 350, method: 'check', note: null },
    { id: 'p-2', student_id: 's-1', school_year: 2026, paid_on: '2026-11-07', amount: 3936.84, method: 'draft', note: 'Aug–Nov' }],
  tuition_charges: [], billing_settings: []
});
const asOf = page => page.evaluate(() => { S.fin.asOf = '2026-12-05'; render() });

test('the office keeps tuition: setup, payments, charges, import and settings', async ({ page }, info) => {
  const tables = FAMILY();
  tables.students.push({ ...KID, id: 's-3', first_name: 'New', grade: 2, student_code: 'DEMO-3', entered_on: '2026-10-01' });
  const accounts = [{ id: 'u-p', role: 'parent', full_name: 'The Lee Family', email: 'lee@example.com', lang: 'ko', invited_at: '2026-11-01', last_sign_in_at: '2026-11-02', students: ['s-1', 's-2'] }];
  const writes = await mockSupabase(page, { tables, accounts });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page);
  await page.evaluate(() => go('fin'));
  await asOf(page);
  await expect(page.locator('#ptitle')).toHaveText('Tuition & billing');
  await expect(page.locator('.box').first()).toContainText('Not set up for billing (1)');
  const older = page.locator('.fin-t tr', { hasText: 'DEMO-1' }), younger = page.locator('.fin-t tr', { hasText: 'DEMO-2' });
  await expect(older).toContainText('The Lee Family');
  await expect(younger).toContainText('Sibling 25%');        // the second child of the family
  await expect(younger).toContainText('$3,216.12');          // $350 + 4 × ($955.37 × 75%)
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));

  // a payment
  await younger.getByRole('button', { name: 'Record payment' }).click();
  await page.fill('.fin-form input[name=amount]', '716.53');
  await page.locator('.fin-form').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#toast')).toContainText('Saved');
  expect(writes.find(w => w.table === 'payments' && w.m === 'POST').body).toMatchObject({ student_id: 's-2', school_year: 2026, amount: 716.53, method: 'draft' });
  await expect(younger).toContainText('$2,499.59');

  // a student who joined in October is set up once and billed from that month
  await page.locator('.acct', { hasText: 'DEMO-3' }).getByRole('button', { name: 'Setup' }).click();
  await page.selectOption('.fin-form select[name=schedule]', 'm12');
  await page.locator('.fin-form').getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => writes.some(w => w.table === 'tuition_accounts')).toBe(true);
  expect(writes.find(w => w.table === 'tuition_accounts' && w.m === 'POST').body).toMatchObject({ student_id: 's-3', school_year: 2026, plan: 'I', schedule: 'm12', starts_on: '2026-10-01', sibling_discount: true });
  await expect(page.locator('.fin-t tr', { hasText: 'DEMO-3' })).toBeVisible();
  await expect(page.getByText('Not set up for billing')).toHaveCount(0);

  // an extra charge (extended care, one hour by default)
  await older.getByRole('button', { name: 'Add charge' }).click();
  await page.locator('.fin-form').getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => writes.some(w => w.table === 'tuition_charges')).toBe(true);
  expect(writes.find(w => w.table === 'tuition_charges' && w.m === 'POST').body).toMatchObject({ student_id: 's-1', kind: 'ec', amount: 7.5 });

  // a payment entered by mistake is deleted
  await older.getByRole('button', { name: 'Record payment' }).click();
  page.once('dialog', d => d.accept());
  await page.locator('.hist span', { hasText: 'Aug–Nov' }).getByRole('button').click();
  await expect.poll(() => writes.some(w => w.table === 'payments' && w.m === 'DELETE')).toBe(true);
  expect(writes.find(w => w.table === 'payments' && w.m === 'DELETE').id).toBe('p-2');

  // bank file import: student codes, unknown codes skipped
  await page.locator('.fin-tools input[type=file]').setInputFiles({ name: 'bank.csv', mimeType: 'text/csv', buffer: Buffer.from('payment_date,student_id,amount,method\r\n2026-12-01,DEMO-2,100,check\r\n2026-12-01,NOPE,5,cash\r\n') });
  await expect(page.locator('#toast')).toContainText('Imported 1 payments (1 skipped)');
  expect(writes.filter(w => w.table === 'payments' && w.m === 'POST').at(-1).body).toEqual([{ student_id: 's-2', school_year: 2026, paid_on: '2026-12-01', amount: 100, method: 'check', note: null }]);

  // settings are one row per school year
  await page.evaluate(() => go('settings'));
  await page.fill('input[name=dueDay]', '10');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.locator('#toast')).toContainText('Settings saved');
  const cfg = writes.find(w => w.table === 'billing_settings');
  expect(cfg.body.school_year).toBe(2026);
  expect(cfg.body.cfg.dueDay).toBe(10);
  expect(cfg.body.cfg.rates.I['6-12'].m10).toBe(984.21);
  expect(problems).toEqual([]);
});

test('a parent sees each child’s balance and payments', async ({ page }, info) => {
  const tables = FAMILY();
  tables.tuition_charges.push({ id: 'x-1', student_id: 's-2', school_year: 2026, kind: 'ec', charged_on: '2026-09-10', amount: 15, note: '2 hours' });
  tables.billing_settings.push({ school_year: 2026, cfg: { dueDay: 7 } });
  await mockSupabase(page, { role: 'parent', tables });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page, 'lee.family@example.com');
  await page.evaluate(() => go('fin'));
  await asOf(page);
  await expect(page.locator('#ptitle')).toHaveText('Tuition & billing');
  await expect(page.locator('.live-fin-kpi .kpi').first()).toContainText('$3,231.12');   // the younger child's $3,216.12 + $15 extended care
  const older = page.locator('.live-fin', { hasText: 'Demo Student' }), younger = page.locator('.live-fin', { hasText: 'Little Student' });
  await expect(older).toContainText('Next: $984.21 on');
  await expect(older).toContainText('Aug–Nov');
  await expect(younger).toContainText('Sibling 25%');
  await expect(younger).toContainText('Extended care');
  await expect(page.getByRole('button', { name: 'Record payment' })).toHaveCount(0);
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await page.getByRole('button', { name: 'Statement' }).click();
  await expect(page.locator('#doc h2')).toHaveText('Tuition Statement');
  await expect(page.locator('#doc .fd-sum .hl')).toContainText('Total balance due$3,231.12');
  await expect(page.locator('#doc')).not.toContainText('Demo statement');
  expect(problems).toEqual([]);
});

// admissions (office only)
test('the office runs admissions from inquiry to enrollment and invites the parent', async ({ page }, info) => {
  const adm = (o) => ({ phone: null, email: null, lang: 'en', stage: 'inquiry', stage_on: '2026-12-01', trial_day: null, interview_on: null, checklist: [], note: null, student_id: null, created_at: '2026-12-01T10:00:00Z', ...o });
  const admissions = [adm({ id: 'ad-1', first_name: 'Early', last_name: 'Caller', grade: 0, guardian: 'Pat Caller' }),
    adm({ id: 'ad-2', first_name: 'Ready', last_name: 'Kid', grade: 3, guardian: 'Min Kid', email: 'new.parent@example.com', lang: 'ko', stage: 'interview', interview_on: '2026-12-10', checklist: ['app', 'rec', 'imm', 'scr'] })];
  const writes = await mockSupabase(page, { tables: { students: [KID], admissions } });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page);
  await page.evaluate(() => go('roster'));
  await page.getByRole('button', { name: /^Admissions/ }).click();
  const col = st => page.locator('.adm-col', { has: page.locator('h3', { hasText: st }) });
  await expect(col('Inquiry')).toContainText('Early Caller');
  await expect(col('Interview')).toContainText('Interview Dec 10');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));

  // a new inquiry
  await page.getByRole('button', { name: 'Add inquiry' }).click();
  const form = page.locator('.off-new form');
  await form.locator('[name=first]').fill('Phone');
  await form.locator('[name=last]').fill('Inquiry');
  await form.locator('[name=guardian]').fill('Sam Inquiry');
  await form.locator('[name=lang]').selectOption('es');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => writes.some(w => w.table === 'admissions' && w.m === 'POST')).toBe(true);
  expect(writes.find(w => w.table === 'admissions' && w.m === 'POST').body).toMatchObject({ first_name: 'Phone', last_name: 'Inquiry', grade: 1, guardian: 'Sam Inquiry', lang: 'es' });
  await expect(col('Inquiry')).toContainText('Phone Inquiry');

  // inquiry → free trial
  await page.locator('.adm-card', { hasText: 'Early Caller' }).getByRole('button', { name: 'Start trial' }).click();
  await expect(col('3-day trial')).toContainText('Trial day 1 of 3');
  expect(writes.find(w => w.table === 'admissions' && w.m === 'PATCH' && w.id === 'ad-1').body).toMatchObject({ stage: 'trial', trial_day: 1 });

  // interview → enrolled: the student record is created and linked
  page.once('dialog', d => d.accept());
  await page.locator('.adm-card', { hasText: 'Ready Kid' }).getByRole('button', { name: 'Enroll' }).click();
  await expect(col('Enrolled')).toContainText('Ready Kid');
  const stu = writes.find(w => w.table === 'students' && w.m === 'POST').body;
  expect(stu).toMatchObject({ first_name: 'Ready', last_name: 'Kid', grade: 3, division: 'lower' });
  const link = writes.filter(w => w.table === 'admissions' && w.id === 'ad-2').at(-1).body;
  expect(link).toMatchObject({ stage: 'enrolled', student_id: stu.id });
  expect(link.checklist).toContain('int');

  // the parent's invitation is prefilled from the admission
  await page.locator('.adm-card', { hasText: 'Ready Kid' }).getByRole('button', { name: 'Invite parent' }).click();
  await expect(page.locator('#ptitle')).toHaveText('Accounts & invitations');
  await expect(page.locator('#invName')).toHaveValue('Min Kid');
  await expect(page.locator('#invEmail')).toHaveValue('new.parent@example.com');
  await expect(page.locator('#invLang')).toHaveValue('ko');
  await expect(page.locator(`#invKids input[value="${stu.id}"]`)).toBeChecked();
  expect(problems).toEqual([]);
});

// an application submitted on the website arrives on the board and fills in the student's record
test('an online application reaches the board and prefills enrollment, tuition and the invitation', async ({ page }, info) => {
  const applications = [{ id: 'app-1', lang: 'ko', created_at: '2026-12-03T15:00:00Z', answers: {
    stu: [{ first: 'Older', last: 'Applicant', grade: '7', dob: '2014-02-03', program: 'full' },
      { first: 'Young', last: 'Applicant', middle: 'Demo', grade: 'K', dob: '2021-04-05', sex: 'F', program: 'core', limits: 'Demo peanut allergy' }],
    street: '1 Example Lane', city: 'Bryan', state: 'TX', zip: '77801', cell: '(000) 555-0199', email: 'family@example.com',
    moName: 'Dana Applicant', moEmail: 'dana@example.com', faName: 'Lee Applicant', months: 'm10', alt: 'altYear', draft: 'draftNo', signature: 'Dana Applicant' } }];
  const card = { phone: '(000) 555-0199', email: 'family@example.com', lang: 'ko', stage: 'interview', stage_on: '2026-12-03', trial_day: null, interview_on: null, checklist: ['app'], note: null, student_id: null, created_at: '2026-12-03T15:00:00Z', guardian: 'Dana Applicant', application_id: 'app-1' };
  const admissions = [{ ...card, id: 'ad-o', first_name: 'Older', last_name: 'Applicant', grade: 7, app_index: 0 },
    { ...card, id: 'ad-y', first_name: 'Young', last_name: 'Applicant', grade: 0, app_index: 1 }];
  const writes = await mockSupabase(page, { tables: { students: [], admissions, applications, tuition_accounts: [], payments: [], tuition_charges: [], billing_settings: [] } });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page);
  await page.evaluate(() => go('roster'));
  await page.getByRole('button', { name: /^Admissions/ }).click();
  const young = page.locator('.adm-card', { hasText: 'Young Applicant' });
  await expect(young).toContainText('Online application · Dec 3');

  // the application in full, in English like the school's records
  await young.getByRole('button', { name: 'Application' }).click();
  const doc = page.locator('#doc');
  await expect(doc.locator('h2')).toHaveText('Application for Admission');
  const field = k => doc.locator('.fd-grid > div', { has: page.locator('dt', { hasText: k }) }).first();
  await expect(field('Date of birth')).toContainText('04/05/2021');
  await expect(field('Program')).toContainText('Core curriculum, part day (K–5)');
  await expect(field('Also applying')).toContainText('Older Applicant (7)');
  await expect(field('Address')).toContainText('1 Example Lane Bryan, TX 77801');
  await expect(doc.locator('.fd-meta')).toContainText('Kindergarten');
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#doc'));
  await page.evaluate(() => closeModal());

  // enrolling copies the date of birth, the phone and the health answer
  page.once('dialog', d => d.accept());
  await young.getByRole('button', { name: 'Enroll' }).click();
  await expect.poll(() => writes.some(w => w.table === 'student_records' && w.m === 'POST')).toBe(true);
  const stu = writes.find(w => w.table === 'students' && w.m === 'POST').body;
  expect(stu).toMatchObject({ first_name: 'Young', last_name: 'Applicant', grade: 0, dob: '2021-04-05' });
  expect(writes.find(w => w.table === 'student_records').body).toMatchObject({ student_id: stu.id, phone: '(000) 555-0199', health: 'Demo peanut allergy' });
  expect(writes.find(w => w.table === 'student_records').body.checklist.sort()).toEqual(['app', 'int']);

  // tuition setup starts from the application's program and payment choice
  await page.locator('.adm-card', { hasText: 'Young Applicant' }).getByRole('button', { name: 'Set up tuition' }).click();
  const setup = page.locator('.live-fin-unset .fin-form');
  await expect(setup.locator('[name=plan]')).toHaveValue('II');
  await expect(setup.locator('[name=schedule]')).toHaveValue('year');

  // the invitation goes to the guardian's own email from the application
  await page.evaluate(() => go('roster'));
  await page.getByRole('button', { name: /^Admissions/ }).click();
  await page.locator('.adm-card', { hasText: 'Young Applicant' }).getByRole('button', { name: 'Invite parent' }).click();
  await expect(page.locator('#invName')).toHaveValue('Dana Applicant');
  await expect(page.locator('#invEmail')).toHaveValue('dana@example.com');
  await expect(page.locator('#invLang')).toHaveValue('ko');
  problems.push(...await layoutIssues(page, '#portal'));
  expect(problems).toEqual([]);
});

// the office's student record and attendance alerts (office only)
test('the office keeps health notes and the checklist, withdraws a student and sees attendance alerts', async ({ page }, info) => {
  const students = [{ ...KID, student_code: 'DEMO-1' }, { ...KID, id: 's-2', first_name: 'Little', grade: 4, student_code: 'DEMO-2' }];
  const student_records = [{ student_id: 's-1', phone: '(000) 555-0100', pickup: 'Demo Parent', health: 'Demo allergy', checklist: ['app', 'imm'], withdrawn: false, withdrawn_on: null }];
  // the high-schooler missed 8 days this semester (2 excused) and was late 7 times: limit reached
  const day = n => `2026-${String(9 + Math.floor(n / 20)).padStart(2, '0')}-${String(1 + n % 20).padStart(2, '0')}`;
  const attendance = [...Array.from({ length: 8 }, (_, i) => ({ id: 'a' + i, student_id: 's-1', date: day(i), status: i < 2 ? 'excused' : 'absent' })),
    ...Array.from({ length: 7 }, (_, i) => ({ id: 't' + i, student_id: 's-1', date: day(20 + i), status: 'tardy' }))];
  const accounts = [{ id: 'u-p', role: 'parent', full_name: 'The Lee Family', email: 'lee@example.com', lang: 'ko', invited_at: '2026-11-01', last_sign_in_at: '2026-11-02', students: ['s-1', 's-2'] }];
  const writes = await mockSupabase(page, { tables: { students, student_records, attendance, tuition_accounts: [], payments: [], tuition_charges: [], billing_settings: [] }, accounts });
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00'));
  const problems = await open(page, 'portal/', 'en');
  await signIn(page);
  await page.evaluate(() => go('roster'));
  const first = page.locator('#pbody .acct', { hasText: 'Demo Student' });
  await expect(first).toContainText('2 of 6 done');
  await expect(first.locator('.tag.urgent')).toHaveText('Demo allergy');

  // edit: a new health note, the screening ticked; then withdraw the younger child
  await first.getByRole('button', { name: 'Open record' }).click();
  await expect(page.locator('#lsPickup')).toHaveValue('Demo Parent');
  await page.fill('#lsHealth', 'Demo allergy · inhaler in office');
  await page.check('#lsDoc_scr');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => writes.some(w => w.table === 'student_records')).toBe(true);
  const rec = writes.find(w => w.table === 'student_records');
  expect(rec.m).toBe('POST');
  expect(rec.body).toMatchObject({ student_id: 's-1', phone: '(000) 555-0100', pickup: 'Demo Parent', health: 'Demo allergy · inhaler in office', checklist: ['app', 'imm', 'scr'], withdrawn: false });
  await expect(first).toContainText('3 of 6 done');
  await page.locator('#pbody .acct', { hasText: 'Little Student' }).getByRole('button', { name: 'Open record' }).click();
  await page.check('#lsWithdrawn');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => writes.filter(w => w.table === 'student_records').length).toBe(2);
  expect(writes.filter(w => w.table === 'student_records')[1].body).toMatchObject({ student_id: 's-2', withdrawn: true, withdrawn_on: '2026-12-05' });
  await expect(page.locator('#pbody .acct.st-withdrawn')).toContainText('Little Student');

  // attendance alerts: from the teachers' daily attendance, withdrawn students left out
  await page.getByRole('button', { name: /^Attendance alerts/ }).click();
  const row = page.locator('.att-t tbody tr', { hasText: 'Demo Student' });
  await expect(row).toContainText('8 of 10 (2 excused)');
  await expect(row.locator('.tag')).toHaveText('At limit');
  await expect(page.locator('.att-t tbody')).not.toContainText('Little Student');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await row.getByRole('button', { name: 'Notice to family' }).click();
  await expect(page.locator('#doc .rem-h')).toContainText('lee@example.com');
  await expect(page.locator('#doc .rem-h')).toContainText('KO');
  expect(problems).toEqual([]);
});

// Form I-20 documents: the office reviews them; the family uploads them before enrollment
test('the office reviews I-20 documents, invites the family and links it at enrollment', async ({ page, browserName }, info) => {
  const card = { grade: 10, guardian: 'Demo Guardian', phone: null, email: 'intl@example.com', lang: 'ko', stage: 'applied', stage_on: '2026-12-04', trial_day: null, interview_on: null, checklist: ['app'], note: null, student_id: null, created_at: '2026-12-04T10:00:00Z', application_id: null, app_index: null, i20: true };
  const admissions = [{ ...card, id: 'ad-i', first_name: 'Visa', last_name: 'Student', parent_id: null },
    { ...card, id: 'ad-j', first_name: 'Ready', last_name: 'Student', stage: 'interview', parent_id: 'u-fam' }];
  const i20_docs = [
    { id: 'd1', admission_id: 'ad-i', item: 'passport', file_path: 'ad-i/passport-1.pdf', file_name: 'passport.pdf', status: 'uploaded', note: null, uploaded_at: '2026-12-05T09:00:00Z', reviewed_at: null },
    { id: 'd2', admission_id: 'ad-i', item: 'funds', file_path: 'ad-i/funds-1.jpg', file_name: 'bank.jpg', status: 'accepted', note: null, uploaded_at: '2026-12-05T09:05:00Z', reviewed_at: '2026-12-05T10:00:00Z' }];
  const accounts = [{ id: 'u-fam', role: 'parent', full_name: 'Ready Family', email: 'ready@example.com', lang: 'en', invited_at: '2026-12-01T00:00:00Z', last_sign_in_at: '2026-12-02T00:00:00Z', students: [] }];
  const writes = await mockSupabase(page, { accounts, tables: { students: [], guardians: [], admissions, applications: [], i20_docs, tuition_accounts: [], payments: [], tuition_charges: [], billing_settings: [] } });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page);
  await page.evaluate(() => go('roster'));
  await page.getByRole('button', { name: /^Admissions/ }).click();
  const visa = page.locator('.adm-card', { hasText: 'Visa Student' });
  await expect(visa).toContainText('I-20 · 2/5');

  // the documents: accept one, ask for one again with a note
  await visa.getByRole('button', { name: 'I-20 documents' }).click();
  const doc = page.locator('#doc');
  await expect(doc.locator('.i20-num')).toContainText('2');
  await expect(doc).toContainText('No family account yet');
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#doc'));
  problems.push(...await layoutIssues(page, '#doc'));
  await doc.locator('tr', { hasText: 'passport' }).getByRole('button', { name: 'Accept' }).click();
  await expect.poll(() => writes.some(w => w.table === 'i20_docs' && w.m === 'PATCH' && w.body.status === 'accepted')).toBe(true);
  await expect(doc.locator('tr', { hasText: 'passport' })).toContainText('Accepted');
  page.once('dialog', d => d.accept('Statement is older than 6 months'));
  await doc.locator('tr', { hasText: 'Bank statement' }).getByRole('button', { name: 'Ask again' }).click();
  await expect.poll(() => writes.find(w => w.table === 'i20_docs' && w.body && w.body.status === 'redo')?.body.note).toBe('Statement is older than 6 months');
  await expect(doc.locator('tr', { hasText: 'Bank statement' })).toContainText('Asked again');

  // invite the family before enrollment: the invitation links the admission, no student needed
  await doc.getByRole('button', { name: 'Invite parent' }).click();
  await expect(page.locator('#invName')).toHaveValue('Demo Guardian');
  await expect(page.locator('#invKids')).toContainText('I-20 application of Visa Student');
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect.poll(() => writes.find(w => w.table === 'invite')?.body).toMatchObject({ role: 'parent', email: 'intl@example.com', student_ids: [], admission_ids: ['ad-i'] });

  // enrolling a student whose family already has an account links it as the parent
  await page.evaluate(() => go('roster'));
  await page.getByRole('button', { name: /^Admissions/ }).click();
  page.once('dialog', d => d.accept());
  await page.locator('.adm-card', { hasText: 'Ready Student' }).getByRole('button', { name: 'Enroll' }).click();
  await expect.poll(() => writes.find(w => w.table === 'guardians')?.body).toMatchObject({ parent_id: 'u-fam' });
  expect(writes.find(w => w.table === 'students' && w.m === 'POST').body).toMatchObject({ first_name: 'Ready', is_international: true });
  expect(problems).toEqual([]);
});

test('a family uploads the I-20 documents and sees how many are in', async ({ page }, info) => {
  const myI20 = [{ admission_id: 'ad-i', first_name: 'Visa', last_name: 'Student', grade: 10, stage: 'applied' }];
  const i20_docs = [
    { id: 'd1', admission_id: 'ad-i', item: 'passport', file_path: 'ad-i/passport-1.pdf', file_name: 'passport.pdf', status: 'accepted', note: null, uploaded_at: '2026-12-05T09:00:00Z', reviewed_at: '2026-12-05T10:00:00Z' },
    { id: 'd2', admission_id: 'ad-i', item: 'funds', file_path: 'ad-i/funds-1.jpg', file_name: 'bank.jpg', status: 'redo', note: 'Statement is older than 6 months', uploaded_at: '2026-12-05T09:05:00Z', reviewed_at: '2026-12-05T10:00:00Z' }];
  const writes = await mockSupabase(page, { role: 'parent', myI20, tables: { students: [], i20_docs, tuition_accounts: [], payments: [], tuition_charges: [], billing_settings: [] } });
  const problems = await open(page, 'portal/', 'ko');
  await signIn(page, 'family@example.com');
  // a family without an enrolled child lands on the documents to upload
  await expect(page.locator('#ptitle')).toHaveText('I-20 서류 제출');
  const nav = await page.locator(info.project.name === 'mobile' ? '#mtab button' : '#pnav button').count();
  expect(nav).toBe(4);
  const box = page.locator('.box.i20');
  await expect(box.locator('.i20-pt b')).toHaveText('5개 중 1개 업로드됨');
  await expect(box.locator('.i20-item')).toHaveCount(6);
  await expect(box.locator('.i20-item.st-redo')).toContainText('사무실: Statement is older than 6 months');
  await expect(box.locator('.i20-item.st-accepted label')).toHaveCount(0);   // accepted: no replacing
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  problems.push(...await layoutIssues(page, '#portal'));

  // upload a new document
  await page.setInputFiles('#i20f-ad-i-sponsor', { name: 'affidavit.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 demo affidavit') });
  await expect(box.locator('.i20-pt b')).toHaveText('5개 중 2개 업로드됨');
  const up = writes.find(w => w.table === 'upload-i20' && w.m === 'POST');
  expect(up.path).toMatch(/^ad-i\/sponsor-\d+\.pdf$/);
  expect(writes.find(w => w.table === 'i20_docs' && w.m === 'POST').body).toMatchObject({ admission_id: 'ad-i', item: 'sponsor', file_name: 'affidavit.pdf', file_path: up.path });
  // replace the one the office asked for again: the old file is removed
  await page.setInputFiles('#i20f-ad-i-funds', { name: 'bank-new.png', mimeType: 'image/png', buffer: Buffer.from('demo png') });
  await expect.poll(() => writes.find(w => w.table === 'i20_docs' && w.m === 'PATCH')?.body.file_name).toBe('bank-new.png');
  await expect.poll(() => writes.some(w => w.table === 'upload-i20' && w.m === 'DELETE')).toBe(true);
  // too large or the wrong kind of file: explained, nothing sent
  const before = writes.length;
  await page.setInputFiles('#i20f-ad-i-records', { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(page.locator('#toast')).toContainText('10MB');
  await page.setInputFiles('#i20f-ad-i-records', { name: 'notes.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('x') });
  await expect(page.locator('#toast')).toContainText('PDF나 사진');
  expect(writes.length).toBe(before);
  // view an uploaded file through a short signed link
  const [popup] = await Promise.all([page.waitForEvent('popup'), box.locator('.i20-item', { hasText: '학생 여권' }).getByRole('button', { name: /보기/ }).click()]);
  await expect.poll(() => writes.some(w => w.table === 'sign-i20' && w.path === 'ad-i/passport-1.pdf')).toBe(true);
  await popup.close();
  expect(problems).toEqual([]);
});

// homeroom: the teacher (here the signed-in user u-office) sees every class average and attendance of their homeroom
test('a homeroom teacher sees each student’s grades and attendance and messages the parent', async ({ page }, info) => {
  const term = (() => { const d = new Date(); return d.getMonth() >= 7 ? `Fall ${d.getFullYear()}` : `Spring ${d.getFullYear()}` })();
  const sem = (() => { const d = new Date(); return d.getMonth() >= 7 ? `${d.getFullYear()}-08-01` : `${d.getFullYear()}-01-01` })();
  const att = [...Array(8)].map((_, i) => ({ id: 'a' + i, student_id: 's-1', date: sem, status: i < 2 ? 'excused' : 'absent' }));
  const tables = {
    students: [KID, { ...KID, id: 's-2', first_name: 'Sample', last_name: 'Child' }],
    classes: [{ id: 'c-hr', name: 'Grade 10 Homeroom', division: 'upper', period: null, homeroom: true, teacher_id: 'u-office', teacher: { full_name: 'Office Tester' } },
      { id: 'c-2', name: 'Algebra II', division: 'upper', period: 3, homeroom: false, teacher_id: 'u-other', teacher: { full_name: 'Mr. Other Teacher' } }],
    enrollments: [{ student_id: 's-1', class_id: 'c-hr' }, { student_id: 's-2', class_id: 'c-hr' }, { student_id: 's-1', class_id: 'c-2' }],
    grades: [{ id: 'g1', student_id: 's-1', class_id: 'c-2', term, label: 'Quiz', score: 62, kind: 'major' }],
    attendance: att
  };
  const contacts = [{ student_id: 's-1', student_name: 'Demo Student', person_id: 'p-1', person_name: 'The Lee Family', person_role: 'parent', person_tag: null }];
  const writes = await mockSupabase(page, { role: 'teacher', tables, contacts });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page, 'teacher@example.com');
  await expect(page.locator(info.project.name === 'desktop' ? '#pnav' : '#mtab')).toContainText(info.project.name === 'desktop' ? 'My homeroom' : 'Homeroom');
  await page.evaluate(() => go('hr'));
  await expect(page.locator('#ptitle')).toHaveText('My homeroom');
  await expect(page.locator('#pbody h2')).toContainText('Grade 10 Homeroom');
  const row = page.locator('.hr-t tbody tr', { hasText: 'Demo Student' });
  await expect(row.locator('.hr-avg li.low')).toContainText('Algebra II');
  await expect(row.locator('.hr-avg li.low')).toContainText('62% · F');
  await expect(row).toContainText('1 below 70');
  await expect(row).toContainText('of 10 allowed · 2 excused');
  await expect(row.locator('.tag', { hasText: 'Watch' })).toBeVisible();
  await expect(page.locator('.hr-t tbody tr', { hasText: 'Sample Child' })).toContainText('No parent account');
  // the attendance in the homeroom class itself is the teacher's own
  await page.evaluate(() => go('att'));
  await expect(page.locator('#atCls')).toContainText('Grade 10 Homeroom');
  await expect(page.locator('.cls-scope')).toHaveCount(0);
  await page.evaluate(() => go('hr'));
  await row.getByRole('button', { name: /Details/ }).click();
  await expect(page.locator('.hr-detail .acadt')).toContainText('Mr. Other Teacher');
  await expect(page.locator('.hr-detail .hr-line')).toHaveText('Homeroom Office Tester');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  // message the parent: a thread about this student opens
  await row.getByRole('button', { name: 'Message The Lee Family' }).click();
  await expect(page.locator('#ptitle')).toHaveText('Messages');
  expect(writes.find(w => w.table === 'threads' && w.m === 'POST').body).toMatchObject({ student_id: 's-1', parent_id: 'p-1', teacher_id: 'u-office' });
  expect(problems).toEqual([]);
});

test('office staff who teach see their own classes first and mark a homeroom class', async ({ page }, info) => {
  const accounts = [{ id: 'u-office', role: 'admin', full_name: 'Office Tester', email: 'office@example.com', lang: 'en', invited_at: '2026-12-01T00:00:00Z', last_sign_in_at: '2026-12-05T00:00:00Z', students: [] }];
  const tables = {
    students: [KID],
    classes: [{ id: 'c-1', name: 'Bible 10', division: 'upper', period: 1, homeroom: false, teacher_id: 'u-office', teacher: { full_name: 'Office Tester' } },
      { id: 'c-2', name: 'Algebra II', division: 'upper', period: 3, homeroom: false, teacher_id: 'u-other', teacher: { full_name: 'Mr. Other Teacher' } }],
    enrollments: [{ student_id: 's-1', class_id: 'c-1' }, { student_id: 's-1', class_id: 'c-2' }], grades: [], attendance: []
  };
  const writes = await mockSupabase(page, { accounts, tables });
  const problems = await open(page, 'portal/', 'ko');
  await signIn(page);
  await page.evaluate(() => go('gb'));
  await expect(page.locator('#gbCls option')).toHaveCount(1);
  await expect(page.locator('#gbCls')).toContainText('Bible 10');
  await page.getByRole('button', { name: '전체 수업' }).click();
  await expect(page.locator('#gbCls option')).toHaveCount(2);
  await expect(page.locator('.cls-scope')).toHaveAttribute('aria-pressed', 'true');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await page.getByRole('button', { name: '내 수업' }).click();
  await expect(page.locator('#gbCls option')).toHaveCount(1);
  // no homeroom yet: no homeroom view; mark Bible 10 as the homeroom class
  await expect(page.locator(info.project.name === 'desktop' ? '#pnav' : '#mtab')).not.toContainText('우리 반');
  await page.evaluate(() => go('classes'));
  await page.locator('.acct', { hasText: 'Bible 10' }).getByRole('button', { name: 'Bible 10 편집' }).click();
  await page.locator('#lcHomeroom').check();
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.locator('.acct', { hasText: 'Bible 10' }).locator('.tag')).toHaveText('담임 반');
  expect(writes.find(w => w.table === 'classes' && w.m === 'PATCH').body).toMatchObject({ name: 'Bible 10', homeroom: true });
  await expect(page.locator(info.project.name === 'desktop' ? '#pnav' : '#mtab')).toContainText('우리 반');
  expect(problems).toEqual([]);
});

// class schedules: class times, a grade's common schedule, a student's own schedule, a parent's week
const MEET = (id, class_id, days, s, e, room = null) => days.map(weekday => ({ id: `${id}-${weekday}`, class_id, weekday, starts_at: s + ':00', ends_at: e + ':00', room }));
const SCH_TABLES = () => ({
  students: [KID, { ...KID, id: 's-2', first_name: 'Sample', last_name: 'Child' }, { ...KID, id: 's-3', first_name: 'Other', last_name: 'Grade', grade: 9 }],
  classes: [
    { id: 'c-eng', name: 'English II', division: 'upper', period: 1, teacher_id: 'u-teacher', teacher: { full_name: 'Mrs. Demo Teacher' } },
    { id: 'c-alg', name: 'Algebra II', division: 'upper', period: 2, teacher_id: null, teacher: null },
    { id: 'c-art', name: 'Art', division: 'upper', period: null, teacher_id: null, teacher: null },
    { id: 'c-k', name: 'Kinder Reading', division: 'lower', period: null, teacher_id: null, teacher: null }],
  enrollments: [{ student_id: 's-2', class_id: 'c-art' }],
  class_meetings: [...MEET('m-eng', 'c-eng', [1, 2, 3, 4, 5], '08:30', '09:20', '201'), ...MEET('m-alg', 'c-alg', [1, 2, 3, 4, 5], '09:25', '10:15'), ...MEET('m-art', 'c-art', [1], '08:40', '09:10', 'Studio')],
  grade_classes: [], grades: [], attendance: []
});
test('the office builds a grade schedule, sees overlaps and adjusts one student', async ({ page }, info) => {
  const accounts = [{ id: 'u-teacher', role: 'teacher', full_name: 'Mrs. Demo Teacher', email: 'teacher@example.com', lang: 'en', invited_at: '2026-12-01T00:00:00Z', last_sign_in_at: null, students: [] }];
  const tables = SCH_TABLES();
  const writes = await mockSupabase(page, { accounts, tables });
  page.on('dialog', d => d.accept());
  const problems = await open(page, 'portal/', 'en');
  await signIn(page);
  await page.evaluate(() => go('sched'));
  await expect(page.locator('#ptitle')).toHaveText('Class schedules');
  await page.selectOption('#schGrade', '10');
  const row = name => page.locator('.sch-c', { hasText: name });
  await expect(row('English II')).toContainText('Fits — no overlap');
  await expect(page.locator('.sch-c', { hasText: 'Kinder Reading' })).toHaveCount(0);   // another division
  await row('English II').getByRole('button', { name: 'Add English II' }).click();
  await row('Algebra II').getByRole('button', { name: 'Add Algebra II' }).click();
  await expect(row('Art')).toContainText('Overlaps English II (Mon');
  await expect(row('Art')).toHaveClass(/st-clash/);
  // pointing at a class previews it on the week (beside the list on wide screens)
  if (info.project.name === 'desktop') {
    await row('Art').hover();
    await expect(page.locator('#schGrid .tt-b.k-clash')).toHaveCount(1);
    await expect(page.locator('#schGrid .tt-b.k-clash')).toContainText('Art');
    await row('Algebra II').hover();
    await expect(page.locator('#schGrid .tt-b.k-clash')).toHaveCount(0);
  }
  await expect(page.locator('#schGrid .tt-b')).toHaveCount(10);
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await page.getByRole('button', { name: 'Save and apply (2)' }).click();
  await expect(page.locator('#toast')).toContainText('Skipped for a time overlap — Sample Child: English II × Art');
  expect(writes.find(w => w.table === 'grade_classes' && w.m === 'POST').body).toEqual([{ grade: 10, class_id: 'c-eng' }, { grade: 10, class_id: 'c-alg' }]);
  const enr = writes.find(w => w.table === 'enrollments' && w.m === 'POST').body;
  expect(enr).toEqual(expect.arrayContaining([{ student_id: 's-1', class_id: 'c-eng' }, { student_id: 's-1', class_id: 'c-alg' }, { student_id: 's-2', class_id: 'c-alg' }]));
  expect(enr).toHaveLength(3);                                          // not Sample (overlap) and not grade 9
  // one student: their differences from the grade, and a change saved straight away
  await page.getByRole('button', { name: 'Student schedules' }).click();
  await page.selectOption('#schStu', 's-2');
  await expect(page.locator('.sch-diff')).toContainText('Added for this student: Art');
  await expect(page.locator('.sch-diff')).toContainText('Not taking from the grade schedule: English II');
  await row('Art').getByRole('button', { name: 'Remove Art' }).click();
  await expect(page.locator('#toast')).toContainText('Art removed for Sample Child');
  expect(writes.some(w => w.table === 'enrollments' && w.m === 'DELETE')).toBe(true);
  await page.getByRole('button', { name: 'Add the grade\'s classes (1)' }).click();
  await expect(page.locator('#toast')).toContainText('Classes added: 1.');
  await expect(page.locator('#schGrid .tt-b')).toHaveCount(10);
  problems.push(...await layoutIssues(page, '#portal'));
  expect(problems).toEqual([]);
});

test('the office sets a class’s days and times', async ({ page }, info) => {
  const accounts = [{ id: 'u-teacher', role: 'teacher', full_name: 'Mrs. Demo Teacher', email: 'teacher@example.com', lang: 'en', invited_at: '2026-12-01T00:00:00Z', last_sign_in_at: null, students: [] }];
  const tables = SCH_TABLES();
  const writes = await mockSupabase(page, { accounts, tables });
  const asked = []; page.on('dialog', d => { asked.push(d.message()); d.accept() });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page);
  await page.evaluate(() => go('classes'));
  await expect(page.locator('.acct', { hasText: 'English II' })).toContainText('Mon, Tue, Wed, Thu, Fri 8:30');
  await page.getByRole('button', { name: 'Add class' }).click();
  await page.fill('#lcName', 'Choir');
  await page.selectOption('#lcTeacher', 'u-teacher');
  const r0 = page.locator('#lcTimes .lc-time').first();
  await r0.locator('label', { hasText: 'Tue' }).click();
  await r0.locator('label', { hasText: 'Thu' }).click();
  await page.fill('#lcS0', '14:00'); await page.fill('#lcE0', '13:00');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#lcMsg')).toHaveText('A class time must end after it starts.');
  await page.fill('#lcE0', '14:50'); await page.fill('#lcR0', 'Music');
  // a second time on Monday, overlapping the teacher's English II
  await page.getByRole('button', { name: 'Add another time' }).click();
  await expect(page.locator('#lcS0')).toHaveValue('14:00');               // kept while the form redraws
  await page.locator('#lcTimes .lc-time').nth(1).locator('label', { hasText: 'Mon' }).click();
  await page.fill('#lcS1', '09:00'); await page.fill('#lcE1', '09:40');
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.acct', { hasText: 'Choir' })).toBeVisible();
  expect(asked.join(' ')).toContain('already has English II');
  const meets = writes.find(w => w.table === 'class_meetings' && w.m === 'POST').body;
  expect(meets).toEqual([
    expect.objectContaining({ weekday: 2, starts_at: '14:00', ends_at: '14:50', room: 'Music' }), expect.objectContaining({ weekday: 4, starts_at: '14:00', room: 'Music' }),
    expect.objectContaining({ weekday: 1, starts_at: '09:00', ends_at: '09:40', room: null })]);
  expect(problems).toEqual([]);
});

test('a parent sees each child’s weekly schedule', async ({ page }, info) => {
  const tables = SCH_TABLES();
  tables.students = [KID]; tables.enrollments = [{ student_id: 's-1', class_id: 'c-eng' }, { student_id: 's-1', class_id: 'c-alg' }];
  await mockSupabase(page, { role: 'parent', tables });
  const problems = await open(page, 'portal/', 'ko');
  await signIn(page, 'lee.family@example.com');
  await page.evaluate(() => go('sched'));
  await expect(page.locator('#ptitle')).toHaveText('수업 시간표');
  await expect(page.locator('.tt-b')).toHaveCount(10);
  await expect(page.locator('.sch-t tr', { hasText: 'English II' })).toContainText('Mrs. Demo Teacher');
  await expect(page.locator('.sch-t tr', { hasText: 'English II' })).toContainText('201');
  await expect(page.locator('.tt-b.k-clash')).toHaveCount(0);
  await expect(page.locator('.sch-kid .hr-line')).toHaveCount(0);           // no homeroom class yet
  await expect(page.getByRole('button', { name: /추가|빼기/ })).toHaveCount(0);   // read only
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  expect(problems).toEqual([]);
});

test('the office sees seats against capacity and prints a class roster', async ({ page }, info) => {
  const accounts = [{ id: 'u-teacher', role: 'teacher', full_name: 'Mrs. Demo Teacher', email: 'teacher@example.com', lang: 'en', invited_at: '2026-12-01T00:00:00Z', last_sign_in_at: null, students: [] },
    { id: 'u-par', role: 'parent', full_name: 'Pat Student', email: 'pat@example.com', lang: 'en', invited_at: '2026-12-01T00:00:00Z', last_sign_in_at: null, students: ['s-1'] }];
  const tables = SCH_TABLES();
  tables.classes[1].capacity = 1;                                    // Algebra II takes one student
  tables.enrollments.push({ student_id: 's-1', class_id: 'c-alg' }, { student_id: 's-1', class_id: 'c-eng' });
  tables.students[0] = { ...KID, student_code: 'DEMO-7', dob: '2011-04-02' };
  tables.student_records = [{ student_id: 's-1', phone: '(979) 555-0100', pickup: '', health: 'Peanut allergy', checklist: [], withdrawn: false, withdrawn_on: null }];
  const writes = await mockSupabase(page, { accounts, tables });
  const asked = []; page.on('dialog', d => { asked.push(d.message()); d.accept() });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page);
  await page.evaluate(() => go('classes'));
  const alg = page.locator('.acct', { hasText: 'Algebra II' });
  await expect(alg).toContainText('Enrolled 1 / 1');
  await expect(alg.locator('.tag.urgent')).toHaveText('Full');
  // a full class asks before adding one more
  await page.evaluate(() => go('sched'));
  await page.getByRole('button', { name: 'Student schedules' }).click();
  await page.selectOption('#schStu', 's-2');
  const row = page.locator('.sch-c', { hasText: 'Algebra II' });
  await expect(row.locator('.sch-seat')).toHaveText('Enrolled 1 / 1 · Full');
  await row.getByRole('button', { name: 'Add Algebra II' }).click();
  await expect(page.locator('#toast')).toContainText('Algebra II added for Sample Child');
  expect(asked.at(-1)).toContain('Algebra II is full (1 / 1)');
  // the roster: basic record and a column per class day, without the days off on the calendar
  await page.evaluate(() => go('classes'));
  await page.getByRole('button', { name: 'Print the roster for English II' }).click();
  await page.selectOption('#rosterMonth', '2026-11');
  const doc = page.locator('#doc');
  await expect(doc.locator('h2')).toHaveText('Class Roster');
  await expect(doc.locator('.fd-title')).toContainText('November 2026');
  await expect(doc.locator('.fd-meta')).toContainText('Mrs. Demo Teacher');
  await expect(doc.locator('.fd-meta')).toContainText('Mon, Tue, Wed, Thu, Fri 8:30 AM–9:20 AM');
  await expect(doc.locator('th.rd')).toHaveCount(16);                 // 21 weekdays − Thanksgiving week
  await expect(doc.locator('th.rd.wk')).toHaveCount(3);               // a rule before each new week (Nov 9, 16, 30)
  const r1 = doc.locator('tbody tr').first();
  await expect(r1).toContainText('Student, Demo');
  await expect(r1).toContainText('DEMO-7');
  await expect(r1).toContainText('04/02/2011');
  await expect(r1.locator('td.gd')).toHaveText('Pat Student(979) 555-0100');
  await expect(doc).not.toContainText('Peanut');                      // health notes stay off the sheet
  await expect(doc.locator('.roster-key .ns')).toContainText('No school (school calendar): Nov 23, Nov 24');
  await expect(doc.locator('.roster-sign')).toContainText('Teacher signature');
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#docModal'));
  await page.getByRole('button', { name: 'Close' }).click();
  // capacity in the class form
  await page.getByRole('button', { name: 'Edit English II' }).click();
  await page.fill('#lcCap', '20');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.acct', { hasText: 'English II' })).toContainText('Enrolled 1 / 20');
  expect(writes.filter(w => w.table === 'classes' && w.m === 'PATCH').at(-1).body).toMatchObject({ capacity: 20 });
  problems.push(...await layoutIssues(page, '#portal'));
  expect(problems).toEqual([]);
});

test('a teacher sees their own week, and office staff who teach see it in Schedules', async ({ page }, info) => {
  const tables = SCH_TABLES();
  tables.classes = tables.classes.map(c => c.id === 'c-k' ? c : { ...c, teacher_id: 'u-office', teacher: { full_name: 'Office Tester' } });
  tables.classes[1].period = 2;
  tables.enrollments = [{ student_id: 's-1', class_id: 'c-eng' }, { student_id: 's-2', class_id: 'c-eng' }, { student_id: 's-1', class_id: 'c-alg' }];
  await mockSupabase(page, { role: 'teacher', tables });
  const problems = await open(page, 'portal/', 'en');
  await signIn(page, 'teacher@example.com');
  await page.evaluate(() => go('sched'));
  await expect(page.locator('#ptitle')).toHaveText('My schedule');
  await expect(page.locator('.sch-teacher .sub')).toContainText('Office Tester · 3 classes · 8.8 hours of class a week');
  await expect(page.locator('.sch-teacher .tt-b')).toHaveCount(11);
  await expect(page.locator('.sch-teacher .tt-b.hit')).toHaveCount(2);             // Art overlaps English II on Monday
  const eng = page.locator('.sch-t tr', { hasText: 'English II' });
  await expect(eng).toContainText('201');
  await expect(eng.locator('.num')).toHaveText('2');
  await expect(page.locator('.sch-t tr', { hasText: 'Algebra II' })).toContainText('Period 2');
  await expect(page.locator('.sch-t tr', { hasText: 'Kinder Reading' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Add|^Remove/ })).toHaveCount(0);   // read only
  problems.push(...await layoutIssues(page, '#portal'));
  if (info.project.name === 'desktop') problems.push(...await axe(page, '#portal'));
  expect(problems).toEqual([]);
});

test('the homeroom teacher is marked on a parent’s schedule', async ({ page }) => {
  const tables = SCH_TABLES();
  tables.classes.push({ id: 'c-hr', name: 'Homeroom 10', division: 'upper', period: null, homeroom: true, teacher_id: 'u-teacher', teacher: { full_name: 'Mrs. Demo Teacher' } });
  tables.class_meetings.push(...MEET('m-hr', 'c-hr', [1, 2, 3, 4, 5], '08:00', '08:25', '201'));
  tables.students = [KID]; tables.enrollments = [{ student_id: 's-1', class_id: 'c-eng' }, { student_id: 's-1', class_id: 'c-alg' }, { student_id: 's-1', class_id: 'c-hr' }];
  await mockSupabase(page, { role: 'parent', tables });
  await open(page, 'portal/', 'en');
  await signIn(page, 'lee.family@example.com');
  await page.evaluate(() => go('sched'));
  await expect(page.locator('.sch-kid .hr-line')).toContainText('Homeroom Mrs. Demo Teacher');
  await expect(page.locator('.sch-kid .hr-line a')).toHaveText('Message');
  await expect(page.locator('.sch-t tr', { hasText: 'English II' }).locator('.tag')).toHaveText('Homeroom');
  await expect(page.locator('.sch-t tr', { hasText: 'Algebra II' }).locator('.tag')).toHaveCount(0);
  await expect(page.locator('.sch-t tr').nth(1)).toContainText('Homeroom 10');
});

test('office staff who teach find their week under Schedules', async ({ page }) => {
  const tables = SCH_TABLES();
  tables.classes[0] = { ...tables.classes[0], teacher_id: 'u-office', teacher: { full_name: 'Office Tester' } };
  await mockSupabase(page, { tables });
  await open(page, 'portal/', 'en');
  await signIn(page);
  await page.evaluate(() => go('sched'));
  await page.getByRole('button', { name: 'My schedule' }).click();
  await expect(page.locator('.sch-teacher .sub')).toContainText('1 class · 4.2 hours');
  await expect(page.locator('.sch-teacher .tt-b')).toHaveCount(5);
});
