// Protected students: sign-in with a student ID, and the office form. (Hidden names: supabase/tests/rls_test_protected_names.sql.)
const { test, expect } = require('@playwright/test');
test('a student ID signs in through the internal address; an email is sent as typed', async ({ page }) => {
  await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' }));
  await page.goto('/portal/');
  await page.evaluate(() => { window.__in = []; P.sb = { auth: { signInWithPassword: a => { __in.push(a.email); return Promise.resolve({ data: null, error: { message: 'x' } }) }, getSession: () => Promise.resolve({ data: {} }) } }; P.render() });
  for (const id of ['MM-2701', 'name@example.org']) {
    await page.fill('input[name=email]', id); await page.fill('input[name=pw]', 'whatever'); await page.click('form[data-submit=loginReal] .btn.dk');
    await expect(page.locator('form[data-submit=loginReal] .callout')).toBeVisible();
  }
  expect(await page.evaluate(() => __in)).toEqual(['mm-2701@id.example.org', 'name@example.org']);
  await page.click('[data-act=forgot]'); await page.fill('input[name=email]', 'MM-2701'); await page.click('[data-act=forgot]');
  await expect(page.locator('.toast, #toast').first()).toContainText(/행정실|office/);
});
