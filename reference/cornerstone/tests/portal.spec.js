// Family Portal demo: every role and view, both children, every language; key flows.
const { test, expect } = require('./fixtures');
const fs = require('fs');
const { LANGS, open, layoutIssues, axe } = require('./helpers');

const VIEWS = { parent: ['home', 'ann', 'msg', 'acad', 'sched', 'doc', 'cal'], teacher: ['home', 'ann', 'msg', 'hr', 'acad', 'att', 'sched', 'cal'], admin: ['home', 'doc', 'students', 'classes', 'sched', 'gb', 'att', 'fin', 'settings', 'people', 'ann', 'msg', 'cal'] };

for (const lang of LANGS) {
  test(`portal [${lang}]: every role, view and child renders cleanly`, async ({ page }, info) => {
    const problems = await open(page, 'portal/', lang);
    for (const role of Object.keys(VIEWS)) {
      await page.evaluate(r => enter(r), role);
      for (const v of VIEWS[role]) {
        for (const child of role === 'parent' && !['ann', 'cal'].includes(v) ? [0, 1] : [0]) {
          await page.evaluate(([v, c]) => { if (S.role === 'parent') pickChild(c); go(v) }, [v, child]);
          const issues = await layoutIssues(page, '#portal');
          problems.push(...issues.map(x => `${role}/${v}/child${child}: ${x}`));
          if (info.project.name === 'desktop' && lang === 'en') problems.push(...(await axe(page, '#portal')).map(x => `${role}/${v}: ${x}`));
        }
      }
    }
    expect(problems).toEqual([]);
  });
}

test('mobile tab bar shows every item for each role', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'mobile only');
  await open(page, 'portal/', 'en');
  for (const [role, n] of [['parent', 7], ['teacher', 8], ['admin', 12]]) {
    await page.evaluate(r => enter(r), role);
    await expect(page.locator('#mtab button')).toHaveCount(n);
  }
});

test('office rejects a request and the family sees the reason', async ({ page }) => {
  await open(page, 'portal/', 'en');
  await page.evaluate(() => { enter('admin'); go('doc') });
  const row = page.locator('.req', { hasText: '#103' });
  await row.getByRole('button', { name: 'Reject' }).click();
  await page.fill('#rj103', 'Please choose pickup or digital delivery.');
  await row.locator('.sbtn.danger').click();
  await page.evaluate(() => { enter('parent'); pickChild(1); go('doc') });
  await expect(page.locator('.reason')).toHaveText('Reason: Please choose pickup or digital delivery.');
  await expect(page.locator('.req .tag.urgent')).toHaveText('Rejected');
});

test('each child only sees their own messages; staff only their own threads', async ({ page }) => {
  await open(page, 'portal/', 'en');
  const names = () => page.locator('.th b').allTextContents();
  await page.evaluate(() => { enter('parent'); pickChild(0); go('msg') });
  expect(await names()).toEqual(['Mrs. Sarah Taylor', 'Front Office', 'Mr. Collins']);
  await page.evaluate(() => { pickChild(1); go('msg') });
  expect(await names()).toEqual(['Mrs. Allen', 'Front Office']);
  await page.evaluate(() => { enter('teacher'); go('msg') });
  expect(await page.evaluate(() => myThreads().map(x => x.owner))).toEqual(['taylor']);
  await page.evaluate(() => { enter('admin'); go('msg') });
  expect(await page.evaluate(() => myThreads().map(x => x.owner))).toEqual(['office', 'office']);
});

test('calendar exports a valid .ics file', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'runs once');
  await open(page, 'portal/', 'ko');
  await page.evaluate(() => { enter('parent'); go('cal') });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.boxh .sbtn.pri')]);
  const file = await dl.path();
  const txt = fs.readFileSync(file, 'utf8');
  const lines = txt.split('\r\n');
  expect(dl.suggestedFilename()).toBe('cornerstone-calendar.ics');
  expect(/[^\r]\n/.test(txt), 'CRLF line endings only').toBe(false);
  expect(Math.max(...lines.map(l => Buffer.byteLength(l))), 'lines folded at 75 octets').toBeLessThanOrEqual(75);
  expect(lines[0]).toBe('BEGIN:VCALENDAR');
  expect((txt.match(/BEGIN:VEVENT/g) || []).length).toBe(23);
  expect(txt).toContain('BEGIN:VTIMEZONE');
  expect(txt).toContain('SUMMARY:성탄 프로그램');
  expect(txt).toContain('DTSTART;VALUE=DATE:20270315');
  expect(txt).toContain('DTEND;VALUE=DATE:20270320'); // spring break Mar 15–19, end is exclusive
  const g = await page.locator('.evx a').first().getAttribute('href');
  expect(g).toMatch(/^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/);
});

test('teacher edits a grade and the family sees the new average', async ({ page }) => {
  await open(page, 'portal/', 'en');
  await page.evaluate(() => { enter('parent'); pickChild(0); go('acad') });
  const englishRow = page.locator('tr', { hasText: 'English II (Honors)' });
  await expect(englishRow.locator('.grade')).toHaveText('A');           // (98 + 95) / 2 = 97
  await page.evaluate(() => { enter('teacher'); go('acad') });
  const cell = page.getByLabel('Grace Kim — Unit 3 Test');
  await cell.fill('71');
  await expect(page.locator('#gbavg-grace')).toHaveText('85% · B');      // live while typing
  await expect(page.locator('#gbDirty')).toBeVisible();
  await page.getByRole('button', { name: 'Save grades' }).click();
  await page.evaluate(() => { enter('parent'); pickChild(0); go('acad') });
  await expect(englishRow.locator('.grade')).toHaveText('B');
  await expect(englishRow).toContainText('85%');
  await expect(englishRow.locator('.tag.green')).toHaveText('Updated');
});

test('gradebook rejects scores outside 0–100 and can add an assignment', async ({ page }) => {
  await open(page, 'portal/', 'en');
  await page.evaluate(() => { enter('teacher'); go('acad') });
  const cell = page.getByLabel('Daniel Park — Essay: Hebrews 11');
  await cell.fill('140');
  await expect(cell).toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: 'Save grades' }).click();
  expect(await page.evaluate(() => S.gradebook.students.find(s => s.key === 'daniel').scores.a1)).toBe(91); // not saved
  await cell.fill('93');
  await page.fill('#gbNew', 'Quiz 4');
  await page.getByRole('button', { name: 'Add assignment' }).click();
  await expect(page.locator('table.gb th', { hasText: 'Quiz 4' })).toBeVisible();
  await page.getByLabel('Daniel Park — Quiz 4').fill('100');
  await page.getByRole('button', { name: 'Save grades' }).click();
  expect(await page.evaluate(() => S.gradebook.assignments.map(a => a.name))).toEqual(['Essay: Hebrews 11', 'Unit 3 Test', 'Quiz 4']);
  await expect(page.locator('#gbavg-daniel')).toHaveText('94% · A');   // (93 + 88 + 100) / 3
});

test('teacher takes attendance and the family sees it', async ({ page }) => {
  await open(page, 'portal/', 'en');
  await page.evaluate(() => { enter('teacher'); go('att') });
  await page.locator('fieldset', { hasText: 'Grace Kim' }).getByText('Absent').click();
  await expect(page.locator('#attSum')).toHaveText('4 present · 1 absent · 0 tardy · 0 excused');
  await page.getByRole('button', { name: 'Save attendance' }).click();
  await page.evaluate(() => { enter('parent'); pickChild(0); go('acad') });
  await expect(page.locator('.kpi', { hasText: 'Absent · Tardy' }).locator('b')).toHaveText('2 · 0');  // was 1 · 0
  await expect(page.locator('.kpi small.today')).toHaveText('Today: Absent');
  await page.evaluate(() => pickChild(1));                                  // Joshua is not in this class
  await expect(page.locator('.kpi small.today')).toHaveCount(0);
});

test('office invites a parent, previews the email in their language, and the parent activates', async ({ page }) => {
  await open(page, 'portal/', 'en');
  await expect(page.locator('.login-card')).toContainText('Invitation only');
  await page.evaluate(() => { enter('admin'); go('people') });
  // validation: a parent needs a linked student
  await page.fill('#invName', 'The Lee Family');
  await page.fill('#invEmail', 'lee.family@example.com');
  await page.selectOption('#invLang', 'es');
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.locator('#invErr')).toHaveText('Link at least one student.');
  await page.locator('#invKids label', { hasText: 'Hannah Lee' }).click();
  await page.getByRole('button', { name: 'Send invitation' }).click();
  const row = page.locator('.acct', { hasText: 'The Lee Family' });
  await expect(row.locator('.tag')).toHaveText('Invited');
  // the preview follows the recipient's language (Spanish), not the UI language (English)
  await expect(page.locator('.mail-h')).toContainText('Está invitado(a) al Portal Familiar de Cornerstone');
  await expect(page.locator('.mail-b')).toContainText('Hola, The Lee Family:');
  // a duplicate email is refused
  await page.fill('#invName', 'Someone');
  await page.fill('#invEmail', 'LEE.family@example.com');
  await page.locator('#invKids label', { hasText: 'Hannah Lee' }).click();
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.locator('#invErr')).toHaveText('This email already has an account.');
  // accept: password rules, then active
  await row.getByRole('button', { name: 'Accept (demo)' }).click();
  await expect(page.locator('#accModal')).toBeVisible();
  await page.fill('#accPw', 'short');
  await page.getByRole('button', { name: 'Activate account' }).click();
  await expect(page.locator('#accErr')).toHaveText('Use at least 8 characters.');
  await page.fill('#accPw', 'correct horse');
  await page.fill('#accPw2', 'correct house');
  await page.getByRole('button', { name: 'Activate account' }).click();
  await expect(page.locator('#accErr')).toHaveText('The passwords don’t match.');
  await page.fill('#accPw2', 'correct horse');
  await page.getByRole('button', { name: 'Activate account' }).click();
  await expect(page.locator('#accModal')).toBeHidden();
  await expect(row.locator('.tag')).toHaveText('Active');
});

test('email templates render in each language', async ({ page }) => {
  await open(page, 'portal/', 'en');
  await page.evaluate(() => { enter('admin'); go('people') });
  const expectSubject = async (tpl, lang, text) => {
    await page.selectOption('#mailTpl', tpl);
    await page.selectOption('#mailLang', lang);
    await expect(page.locator('.mail-h')).toContainText(text);
  };
  await expectSubject('doc', 'ko', '서류가 준비되었습니다: 재학 증명서');
  await expectSubject('ann', 'zh', '新通知：圣诞节目 — 12 月 17 日（周四）');
  await expectSubject('msg', 'es', 'Nuevo mensaje de Mrs. Sarah Taylor');
  await expectSubject('invite', 'en', 'You’re invited to the Cornerstone Family Portal');
});

test('issued document downloads as a real PDF', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'runs once');
  await open(page, 'portal/', 'en');
  await page.evaluate(() => { enter('parent'); pickChild(0); go('doc') });
  await page.getByRole('button', { name: 'Download' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
  expect(dl.suggestedFilename()).toBe('CCA-101-enrollment.pdf');
  const buf = fs.readFileSync(await dl.path());
  expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(buf.length).toBeGreaterThan(4000);                     // fonts + crest image embedded
  // parse it back with pdf-lib (already loaded in the page): one US Letter page, titled
  const info2 = await page.evaluate(async b64 => {
    const d = await PDFLib.PDFDocument.load(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
    const p = d.getPage(0).getSize();
    return { pages: d.getPageCount(), title: d.getTitle(), w: Math.round(p.width), h: Math.round(p.height) };
  }, buf.toString('base64'));
  expect(info2).toEqual({ pages: 1, title: 'Enrollment Verification Letter — CCA-101', w: 612, h: 792 });
});

test('portal is installable and opens offline', async ({ page, context, baseURL }, info) => {
  test.skip(info.project.name !== 'desktop', 'runs once');
  const res = await page.request.get('portal/manifest.webmanifest');
  const m = await res.json();
  expect(m.display).toBe('standalone');
  for (const icon of m.icons) expect((await page.request.get(new URL(icon.src, baseURL + 'portal/').href)).ok(), icon.src).toBe(true);
  expect(m.icons.some(i => i.purpose === 'maskable')).toBe(true);
  await open(page, 'portal/', 'en');
  await page.evaluate(async () => { await navigator.serviceWorker.ready });
  await page.reload();                                           // now controlled by the service worker
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.login-card h2')).toHaveText('Welcome home.');
  await page.evaluate(() => enter('parent'));
  await expect(page.locator('#ptitle')).toHaveText('Home');
  await context.setOffline(false);
});

test('letter grades follow the handbook scale for each grade band', async ({ page }) => {
  await open(page, 'portal/', 'en');
  const L = (p, g) => page.evaluate(([p, g]) => letter(p, g), [p, g]);
  // grades 1-5: plus/minus letters
  expect(await L(97, 4)).toBe('A+'); expect(await L(93, 4)).toBe('A-'); expect(await L(88, 4)).toBe('B+');
  expect(await L(66, 4)).toBe('D'); expect(await L(65, 4)).toBe('F');
  // grades 6-12: A/B/C/F only
  expect(await L(97, 10)).toBe('A'); expect(await L(89, 10)).toBe('B'); expect(await L(70, 10)).toBe('C'); expect(await L(69, 10)).toBe('F');
});

test('supply lists, handbook and application are downloadable PDFs', async ({ request }) => {
  for (const f of ['handbook-2026-27', 'application-2026-27', 'supplies-kindergarten', 'supplies-grade-1', 'supplies-grades-2-3', 'supplies-grades-4-5', 'supplies-middle-school', 'supplies-high-school']) {
    const r = await request.get(`files/${f}.pdf`);
    expect(r.ok(), f).toBe(true);
    expect((await r.body()).subarray(0, 5).toString(), f).toBe('%PDF-');
  }
});

test('tuition: discounts, arrears, payments and spreadsheet exchange', async ({ page }) => {
  await open(page, 'portal/', 'en');
  await page.evaluate(() => { enter('admin'); go('fin') });
  // sibling discount: the Martinez family's third child gets 50% off (Plan II K, 12 months: 585.74 → 292.87)
  const mia = page.locator('tr', { hasText: 'Mia Martinez' }).first();
  await expect(mia).toContainText('Sibling 50%');
  await expect(mia).toContainText('$292.87');
  // prepaying the year takes 5% off: 9,842.13 × 0.95
  await expect(page.locator('tr', { hasText: 'Emma Johnson' }).first()).toContainText('$9,350.02');
  // Noah is behind two drafts; recording the amount due brings the account current
  const noah = () => page.locator('tr', { hasText: 'Noah Williams' }).first();
  await expect(noah()).toHaveClass(/st-overdue/);
  await page.click('.fin-filter button:has-text("Overdue")');
  await expect(page.locator('.fin-t tbody tr').filter({ hasText: 'Noah Williams' })).toHaveCount(1);
  await noah().getByRole('button', { name: 'Record payment' }).click();
  await page.locator('.fin-form button:has-text("Save")').click();
  await page.click('.fin-filter button:has-text("All")');
  await expect(noah()).not.toHaveClass(/st-overdue/);
  // a custom discount changes the installment
  await page.locator('tr', { hasText: 'Ava Brown' }).first().getByRole('button', { name: 'Setup' }).click();
  await page.fill('.fin-form input[name=pct]', '10');
  await page.fill('.fin-form input[name=note]', 'Staff');
  await page.locator('.fin-form button:has-text("Save")').click();
  await expect(page.locator('tr', { hasText: 'Ava Brown' }).first()).toContainText('$759.15');      // 843.50 × 0.9
  // export: one CSV with the accounts and the payment ledger
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Export to Excel (CSV)')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  expect(csv.split('\r\n')[0]).toContain('student_id,name,family,grade,plan');
  expect(csv).toContain('payment_date,student_id,amount,method,note');
  // import: payments from a spreadsheet (bad rows are skipped)
  const r = await page.evaluate(() => finImportText('payment_date,student_id,amount,method\r\n2026-12-01,S111,246.06,check\r\n2026-12-01,S999,10,cash\r\nnot-a-date,S101,5,cash\r\n'));
  expect(r).toEqual({ added: 1, skipped: 2 });
});

test('report cards and transcripts list the grades and GPA', async ({ page }) => {
  await open(page, 'portal/', 'en');
  await page.evaluate(() => { enter('parent'); pickChild(0); go('acad') });
  await page.getByRole('button', { name: 'Download transcript (unofficial)' }).click();
  const doc = page.locator('#doc');
  await expect(doc).toContainText('UNOFFICIAL TRANSCRIPT');
  await expect(doc.locator('.doc-t tr')).toHaveCount(7);                       // header + 6 courses
  await expect(doc).toContainText('GPA 4.00 weighted');                        // English II (Honors) earns a 5.0
  await expect(doc.locator('.seal')).toHaveCount(0);
  await page.evaluate(() => { closeModal(); pickChild(1); go('acad') });
  await page.getByRole('button', { name: 'Download report card (unofficial)' }).click();
  await expect(doc).toContainText('Bible');
  await expect(doc.locator('.doc-t tr').nth(5)).toContainText('A+');           // Bible 97% on the grades 1–5 scale
});

test('office: a new student joins billing; settings, extra charges, late fees, statements and reminders', async ({ page }) => {
  await open(page, 'portal/', 'en');
  await page.evaluate(() => { enter('admin'); go('students') });
  // add a third Kim child: billing is created with the sibling discount (3rd child, 50%)
  await page.click('text=Add student');
  await page.fill('.off-new input[name=name]', 'Ruth Kim');
  await page.selectOption('.off-new select[name=grade]', '1');
  await page.fill('.off-new input[name=family]', 'Kim');
  await page.fill('.off-new input[name=gname]', 'Daniel & Sarah Kim');
  await page.click('.off-new button:has-text("Save")');
  await expect(page.locator('.off-t tr', { hasText: 'Ruth Kim' })).toContainText('0 of 6 done');
  await page.evaluate(() => go('fin'));
  const ruth = page.locator('.fin-t tr', { hasText: 'Ruth Kim' }).first();
  await expect(ruth).toContainText('Sibling 50%');
  await expect(ruth).toContainText('$477.69');                            // 955.37 × 0.5 (rounded to the cent)
  // settings: a new rate recalculates every account
  await page.evaluate(() => go('settings'));
  await page.fill('input[name=r_I_1-5_m10]', '1000');
  await page.click('text=Save settings');
  await page.evaluate(() => go('fin'));
  await expect(ruth).toContainText('$500.00');
  // extra charge: 3 hours of extended care at $7.50
  await page.locator('.fin-t tr', { hasText: 'Ava Brown' }).first().getByRole('button', { name: 'Add charge' }).click();
  await page.fill('.fin-form input[name=qty]', '3');
  await page.locator('.fin-form input[name=qty]').dispatchEvent('input');
  await expect(page.locator('.fin-form input[name=amount]')).toHaveValue('22.50');
  await page.click('.fin-form button:has-text("Save")');
  await expect(page.locator('.fin-t tr', { hasText: 'Ava Brown' }).first()).toContainText('1 extra charges · $22.50');
  // automatic late fees add $30 per overdue installment
  const owedBefore = await page.evaluate(() => account(S.fin.students.find(s => s.id === 'S108')).owed);
  await page.evaluate(() => { S.cfg.autoLate = true; S.cfg.lateGrace = 0; render() });
  const a = await page.evaluate(() => { const x = account(S.fin.students.find(s => s.id === 'S108')); return { owed: x.owed, late: x.rows.filter(r => r.label === 'x:late').length } });
  expect(a.late).toBeGreaterThan(0);
  expect(a.owed).toBeCloseTo(owedBefore + 30 * a.late, 2);
  // statement and reminders (in the family's language)
  await page.evaluate(() => openStatement('Martinez'));
  await expect(page.locator('#doc h2')).toHaveText('Tuition Statement');
  await expect(page.locator('#doc')).toContainText('Mia Martinez');
  await page.evaluate(() => { closeModal(); return openReminders(['Martinez']) });
  await expect(page.locator('#doc .rem-i')).toContainText('Recordatorio de colegiatura');
});

test('admissions pipeline enrolls a family; attendance alerts follow the handbook limits', async ({ page }, info) => {
  await open(page, 'portal/', 'en');
  await page.evaluate(() => { enter('admin'); go('students'); offTab('adm') });
  if (info.project.name === 'desktop') expect(await axe(page)).toEqual([]);
  expect(await layoutIssues(page)).toEqual([]);
  // a new inquiry moves through trial, application and interview, then enrolls
  await page.click('text=Add inquiry');
  await page.fill('.off-new input[name=name]', 'Grace Turner');
  await page.selectOption('.off-new select[name=grade]', '3');
  await page.fill('.off-new input[name=family]', 'Turner');
  await page.fill('.off-new input[name=guardian]', 'Kate Turner');
  await page.click('.off-new button:has-text("Save")');
  const card = () => page.locator('.adm-card', { hasText: 'Grace Turner' });
  for (const step of ['Start trial', 'Application received', 'Schedule interview', 'Enroll']) await card().getByRole('button', { name: step }).click();
  await expect(page.locator('.adm-col', { hasText: 'Enrolled' }).locator('.adm-card', { hasText: 'Grace Turner' })).toHaveCount(1);
  // the new student appears in records and in tuition, billed from this month (not back to August)
  await page.evaluate(() => offTab('records'));
  await expect(page.locator('.off-t tr', { hasText: 'Grace Turner' })).toHaveCount(1);
  await page.evaluate(() => go('fin'));
  const gt = page.locator('.fin-t tr', { hasText: 'Grace Turner' }).first();
  await expect(gt).toContainText('$955.37');
  await expect(gt).not.toHaveClass(/st-overdue/);
  // attendance: Noah is at the tardy limit, Emma (grade 11) is close to 10 absences; one more absence puts her at the limit
  await page.evaluate(() => { go('students'); offTab('att') });
  if (info.project.name === 'desktop') expect(await axe(page)).toEqual([]);
  await expect(page.locator('.att-t tr', { hasText: 'Noah Williams' })).toContainText('At limit');
  const emma = page.locator('.att-t tr', { hasText: 'Emma Johnson' });
  await expect(emma).toContainText('Watch');
  await emma.getByRole('button', { name: '+ Absence' }).click();
  await emma.getByRole('button', { name: '+ Absence' }).click();
  await expect(page.locator('.att-t tr', { hasText: 'Emma Johnson' })).toContainText('At limit');
  await page.locator('.att-t tr', { hasText: 'Emma Johnson' }).getByRole('button', { name: 'Notice to family' }).click();
  await expect(page.locator('#doc')).toContainText('lose credit after 10 absences');
});

test('portal calendar: month grid with no-school, early-release and Saturday days', async ({ page }) => {
  await page.goto('portal/');
  await page.waitForFunction(() => typeof enter === 'function' && typeof I18N !== 'undefined' && I18N.lang);
  await page.evaluate(() => { enter('parent'); S.calMonth = '2026-11'; go('cal') });
  await expect(page.locator('.pcal-head h3')).toHaveText('November 2026');
  await expect(page.locator('.pcal td.k-off')).toHaveCount(5);
  await page.click('.pcal-nav[data-step="1"]');
  await expect(page.locator('.pcal-head h3')).toHaveText('December 2026');
  await expect(page.locator('.pcal td.k-sat')).toHaveCount(2);
  await expect(page.locator('.pcal td.k-early span')).toHaveText('18');
  await expect(page.locator('.cal p')).toHaveCount(5);
});

test('demo office: classes, schedules, gradebook and attendance work without signing in', async ({ page }) => {
  await open(page, 'portal/', 'en');
  page.on('dialog', d => d.accept());
  await page.evaluate(() => { enter('admin'); go('classes') });
  await expect(page.locator('#pbody .acct')).toHaveCount(21);
  await expect(page.locator('#pbody .acct', { hasText: 'Yearbook' })).toContainText('Full');
  // a new class with a time, then its printed roster
  await page.getByRole('button', { name: 'Add class' }).click();
  await page.fill('#lcName', 'Debate');
  await page.selectOption('#lcTeacher', { label: 'Mr. Bennett · Teacher' });
  await page.locator('#lcTimes .lc-days input[value="2"]').check();
  await page.locator('#lcTimes .lc-days input[value="4"]').check();
  await page.fill('#lcS0', '14:20'); await page.fill('#lcE0', '15:10');
  await page.locator('#lcKids label', { hasText: 'Grace Kim' }).locator('input').check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#pbody .acct', { hasText: 'Debate' })).toContainText('Tue, Thu');
  await page.locator('#pbody .acct', { hasText: 'Algebra II' }).getByRole('button', { name: /roster/i }).click();
  await expect(page.locator('#doc h2')).toHaveText('Class Roster');
  await expect(page.locator('#doc td.gd').first()).toContainText('(979) 555-');
  await page.keyboard.press('Escape');
  await expect(page.locator('#docModal')).not.toHaveClass(/open/);
  // a student's own schedule shows what differs from the grade's
  await page.evaluate(() => go('sched'));
  await expect(page.locator('.sch-main h2')).toHaveText('Grade 10 common schedule');
  await page.getByRole('button', { name: 'Student schedules' }).click();
  await page.selectOption('#schStu', { label: 'Hannah Lee · Grade 10' });
  await expect(page.locator('.sch-diff')).toContainText('World History');
  // gradebook: a score changes the average and is kept after saving
  await page.evaluate(() => go('gb'));
  await page.selectOption('#gbCls', { label: 'English II (Honors) · Period 2' });
  const cell = page.getByLabel('Grace Kim — Project');
  await cell.fill('100');
  await page.getByRole('button', { name: 'Save grades' }).click();
  await page.evaluate(() => { go('att'); go('gb') });
  await expect(page.getByLabel('Grace Kim — Project')).toHaveValue('100');
  // attendance for today
  await page.evaluate(() => go('att'));
  await page.locator('.attrow', { hasText: 'Grace Kim' }).getByText('Absent').click();
  await page.getByRole('button', { name: 'Save attendance' }).click();
  await expect(page.locator('#pbody .tag.green')).toBeVisible();
});

test('demo teacher: My homeroom with averages, attendance and parents', async ({ page }) => {
  await open(page, 'portal/', 'en');
  await page.evaluate(() => { enter('teacher'); go('hr') });
  await expect(page.locator('#ptitle')).toHaveText('My homeroom');
  await expect(page.locator('.hr-t tbody > tr')).toHaveCount(3);
  const grace = page.locator('.hr-t tr', { hasText: 'Grace Kim' });
  await expect(grace.locator('.hr-avg li')).toHaveCount(6);
  await grace.getByRole('button', { name: /Details/ }).click();
  await expect(page.locator('.hr-detail h2')).toHaveText('Grace Kim');
  await grace.getByRole('button', { name: /Message/ }).click();
  await expect(page.locator('#ptitle')).toHaveText('Messages');
  await page.evaluate(() => go('hr'));
  await page.locator('.hr-t tr', { hasText: 'Daniel Park' }).getByRole('button', { name: /Message/ }).click();
  await expect(page.locator('.toast, #toast').first()).toContainText('Kim family');
});

test('demo parent: each child shows their homeroom teacher', async ({ page }) => {
  await open(page, 'portal/', 'ko');
  await page.evaluate(() => enter('parent'));
  await expect(page.locator('.hr-card')).toContainText('담임 선생님');
  await expect(page.locator('.hr-card b')).toHaveText('Mrs. Sarah Taylor');
  await page.evaluate(() => pickChild(1));
  await expect(page.locator('.hr-card b')).toHaveText('Mrs. Allen');
  await page.evaluate(() => go('acad'));
  await expect(page.locator('.hr-line')).toContainText('Mrs. Allen');
  await expect(page.locator('.acadt .col-t .tag')).toHaveCount(5);
  await page.evaluate(() => go('home'));
  await page.locator('.hr-card button').click();
  await expect(page.locator('.conv-h b')).toHaveText('Mrs. Allen');
  await expect(page.locator('.th.on .tag')).toHaveText('담임');
  // Schedule: the homeroom line and a tag beside each of that teacher's classes
  await page.evaluate(() => { pickChild(0); go('sched') });
  await expect(page.locator('.sch-kid .hr-line')).toContainText('Mrs. Sarah Taylor');
  await expect(page.locator('.sch-t .tag')).toHaveCount(2);                 // Homeroom 10, English II
  await expect(page.locator('.sch-t tr').nth(1)).toContainText('Homeroom 10');
  await page.locator('.sch-kid .hr-line a').click();
  await expect(page.locator('.conv-h b')).toHaveText('Mrs. Sarah Taylor');
  // the teacher's own week tags the homeroom class
  await page.evaluate(() => { enter('teacher'); go('sched') });
  await expect(page.locator('.sch-t tr', { hasText: 'Homeroom 10' }).locator('.tag')).toHaveText('담임 반');
});
