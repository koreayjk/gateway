// Online forms (forms/): validation, completed PDF download, email to the office.
const { test, expect, SUPABASE } = require('./fixtures');
const { open, layoutIssues, axe } = require('./helpers');

const pdfOf = async dl => { const fs = require('fs'); const b = fs.readFileSync(await dl.path()); return b };

test('application: validates, estimates tuition, files it online, then offers the PDF', async ({ page }) => {
  const problems = await open(page, 'forms/', 'ko');
  const f = page.locator('#fm-application');
  let posted = null, posts = 0;
  await page.route(SUPABASE + '/functions/v1/submit-application', r => { posts++; posted = r.request().postDataJSON(); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }) });
  await expect(f.locator('legend.fm-h').first()).toHaveText('학생');
  // before filing: Submit only, with the captcha above it; the PDF and email come later
  await expect(page.locator('#fm-application-cap')).toHaveText('captcha ok (ko)');
  await expect(f.locator('[data-act="pdf"]')).toBeHidden();
  await expect(f.locator('[data-act="send"]')).toHaveCount(0);
  // empty submit: errors, focus on the first one
  await f.locator('[data-act="submit"]').click();
  await expect(page.locator('#fm-application-err')).toBeVisible();
  await expect(page.locator('#fm-application-stu0-first')).toBeFocused();
  // Korean letters are refused (the PDF is in English)
  await page.fill('#fm-application-stu0-first', '민준');
  await f.locator('[data-act="submit"]').click();
  await expect(page.locator('#fm-application-stu0-first-e')).toHaveText('영문으로 입력해 주세요');
  await page.fill('#fm-application-stu0-first', 'Minjun');
  await page.fill('#fm-application-stu0-last', 'Testfamily');
  await page.fill('#fm-application-stu0-dob', '2018-03-04');
  await f.locator('#fm-application-stu0-sex input[value="M"]').check();
  await page.selectOption('#fm-application-stu0-grade', '3');
  await f.locator('#fm-application-stu0-program input[value="full"]').check();
  // second student
  await f.locator('[data-add="stu"]').click();
  await expect(page.locator('#fm-application-stu1-first')).toBeFocused();
  await page.fill('#fm-application-stu1-first', 'Seoyeon');
  await page.fill('#fm-application-stu1-last', 'Testfamily');
  await page.fill('#fm-application-stu1-dob', '2020-05-06');
  await f.locator('#fm-application-stu1-sex input[value="F"]').check();
  await page.selectOption('#fm-application-stu1-grade', 'K');
  await f.locator('#fm-application-stu1-program input[value="core"]').check();
  for (const [id, v] of [['street', '1 Example Lane'], ['city', 'Bryan'], ['zip', '77801'], ['cell', '555-0100'], ['email', 'parent@example.com'], ['initMed', 'AT'], ['initPol', 'AT'], ['signature', 'Alex Testfamily'], ['initLate', 'AT']])
    await page.fill('#fm-application-' + id, v);
  // an F-1 student: the I-20 questions appear (and are required) only when ticked
  await expect(page.locator('#fm-application-citizenship')).toBeHidden();
  await page.check('#fm-application-intl');
  await page.fill('#fm-application-citizenship', 'Korea');
  await page.fill('#fm-application-residence', 'Korea');
  await f.locator('#fm-application-transfer input[value="no"]').check();
  // bank section appears only with the draft authorization (hidden answers are not required either)
  await expect(page.locator('#fm-application-acctNames')).toBeHidden();
  await expect(page.locator('#fm-application-routing')).toBeDisabled();
  await f.locator('#fm-application-draft input[value="draftYes"]').check();
  await expect(page.locator('#fm-application-acctNames')).toBeVisible();
  await page.fill('#fm-application-acctNames', 'Alex Testfamily');
  await f.locator('#fm-application-acctType input[value="checking"]').check();
  await page.fill('#fm-application-bank', 'Example Bank');
  await page.fill('#fm-application-routing', '1234');
  await page.fill('#fm-application-account', '000123');
  // tuition estimate: 9,553.72 + 7,028.89 x 0.75 = 14,825.39
  await f.locator('[data-calc]').click();
  await expect(page.locator('#fm-application-total')).toHaveValue('14825.39');
  await expect(page.locator('#fm-application-monthly')).toHaveValue('1482.54');
  await f.locator('[data-act="submit"]').click();
  await expect(page.locator('#fm-application-routing-e')).toHaveText('라우팅 번호는 9자리 숫자입니다');
  expect(posts).toBe(0);
  await page.fill('#fm-application-routing', '111000025');
  // Submit files it with the office (without bank numbers) and the form gives way to a confirmation ...
  await f.locator('[data-act="submit"]').click();
  await expect(f).toHaveAttribute('data-received', 'yes');
  const thanks = page.locator('#fm-application-thanks');
  await expect(thanks.locator('h3')).toHaveText('입학신청서가 접수되었습니다');
  await expect(thanks.locator('h3')).toBeFocused();
  await expect(thanks).toContainText('Minjun Testfamily · Seoyeon Testfamily');
  await expect(page.locator('#fm-application-stu0-first')).toBeHidden();
  await expect(f.locator('[data-act="submit"]')).toBeHidden();
  expect(posted.lang).toBe('ko');
  expect(posted.token).toBe('test-token');
  expect(posted.answers.stu.map(x => `${x.first} ${x.grade} ${x.program}`)).toEqual(['Minjun 3 full', 'Seoyeon K core']);
  expect(posted.answers.email).toBe('parent@example.com');
  expect([posted.answers.intl, posted.answers.citizenship, posted.answers.transfer]).toEqual([true, 'Korea', 'no']);
  await expect(thanks.locator('.fm-i20 li')).toHaveCount(6);
  await expect(thanks.locator('.fm-i20')).toContainText('학생 여권');
  expect(posted.answers.routing).toBeUndefined();
  expect(posted.answers.account).toBeUndefined();
  expect(await layoutIssues(page)).toEqual([]);
  // ... with the completed PDF as the family's copy
  const [dl] = await Promise.all([page.waitForEvent('download'), thanks.locator('[data-act="pdf"]').click()]);
  expect(dl.suggestedFilename()).toBe('CCA-Application-2026-27-Testfamily.pdf');
  const b = await pdfOf(dl);
  expect(b.subarray(0, 5).toString()).toBe('%PDF-');
  expect(b.length).toBeGreaterThan(5000);
  await expect(page.locator('#fm-application-done')).toContainText('CCA-Application-2026-27-Testfamily.pdf');
  // a reload in this tab shows the confirmation again (answers kept, bank numbers not) and files nothing twice
  await page.reload();
  await expect(page.locator('#fm-application-thanks h3')).toHaveText('입학신청서가 접수되었습니다');
  expect(posts).toBe(1);
  // a new application starts from an empty form
  await page.locator('#fm-application-thanks [data-act="new"]').click();
  await expect(page.locator('#fm-application-thanks')).toHaveCount(0);
  await expect(page.locator('#fm-application-stu0-first')).toHaveValue('');
  await expect(page.locator('#fm-application-cap')).toHaveText('captcha ok (ko)');
  expect(problems).toEqual([]);
});

test('application: when online filing fails, the family is told to email the PDF and can go back', async ({ page }) => {
  await open(page, 'forms/', 'en');
  await page.route(SUPABASE + '/functions/v1/submit-application', r => r.fulfill({ status: 500, body: '{}' }));
  await page.evaluate(() => sessionStorage.setItem('cca.form.application', JSON.stringify({ stu: [{ first: 'Sam', last: 'Example', dob: '2018-01-02', sex: 'M', grade: '2', program: 'full' }],
    street: '1 Example Lane', city: 'Bryan', zip: '77801', cell: '555-0100', email: 'p@example.com', initMed: 'AE', initPol: 'AE', signature: 'Alex Example', initLate: 'AE', draft: 'draftNo', total: '9553.72', months: 'm10' })));
  await page.reload();
  await page.locator('#fm-application [data-act="submit"]').click();
  const box = page.locator('#fm-application-thanks.fail');
  await expect(box.locator('h3')).toHaveText('Your application was not filed online');
  await expect(box).toContainText('office@bvcca.com');
  await box.locator('[data-act="back"]').click();
  await expect(page.locator('#fm-application-stu0-first')).toHaveValue('Sam');
});

test('teacher recommendation and statement of cooperation: PDF and email to the office', async ({ page }) => {
  await open(page, 'forms/#recommendation', 'en');
  const r = page.locator('#fm-recommendation');
  await expect(r).toBeVisible();
  await page.fill('#fm-recommendation-stuName', 'Sam Example');
  await page.fill('#fm-recommendation-teacher', 'Pat Teacher');
  await page.fill('#fm-recommendation-school', 'Example Elementary');
  await r.locator('#fm-recommendation-oral input[value="sup"]').check();
  await r.locator('#fm-recommendation-words input[value="helpful"]').check();
  await r.locator('#fm-recommendation-recommend input[value="rec"]').check();
  await page.fill('#fm-recommendation-tSign', 'Pat Teacher');
  const [dl] = await Promise.all([page.waitForEvent('download'), r.locator('[data-act="send"]').click()]);
  expect(dl.suggestedFilename()).toBe('CCA-Teacher-Recommendation-Example.pdf');
  expect((await pdfOf(dl)).subarray(0, 5).toString()).toBe('%PDF-');
  const mail = decodeURIComponent(await r.getAttribute('data-mailto'));
  expect(mail).toContain('mailto:office@bvcca.com?subject=Teacher Recommendation — Sam Example');
  expect(mail).toContain('Teacher: Pat Teacher, Example Elementary');

  await page.locator('.fm-tabs a[href="#cooperation"]').click();
  const c = page.locator('#fm-cooperation');
  await expect(c).toBeVisible();
  await expect(page.locator('#recommendation')).toBeHidden();
  await page.fill('#fm-cooperation-stuName', 'Sam Example');
  await page.selectOption('#fm-cooperation-grade', '4');
  await page.check('#fm-cooperation-agree1');
  await page.fill('#fm-cooperation-stuSign', 'Sam Example');
  await page.check('#fm-cooperation-agree3');
  await c.locator('#fm-cooperation-photo input[value="yearbook"]').check();
  await page.fill('#fm-cooperation-signature', 'Alex Example');
  const [dl2] = await Promise.all([page.waitForEvent('download'), c.locator('[data-act="pdf"]').click()]);
  expect(dl2.suggestedFilename()).toBe('CCA-Statement-of-Cooperation-Example.pdf');
});

test('forms page: every language, layout and accessibility', async ({ page }) => {
  for (const lang of ['en', 'ko', 'zh', 'es']) {
    const problems = await open(page, 'forms/', lang);
    await page.locator('#fm-application [data-act="submit"]').click(); // show the error state too
    await page.locator('#fm-application-draft input').first().check();
    expect(await layoutIssues(page), lang).toEqual([]);
    expect(problems, lang).toEqual([]);
  }
  for (const id of ['application', 'recommendation', 'cooperation']) {
    await page.goto('forms/#' + id);
    await page.waitForFunction(i => document.getElementById('fm-' + i), id);
    expect(await axe(page), id).toEqual([]);
  }
});
