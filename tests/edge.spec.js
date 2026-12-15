const { test, expect } = require('@playwright/test');
test('invite-user validation', async () => {
  const { validateInvite } = await import('../supabase/functions/invite-user/validate.mjs');
  const ok = validateInvite({ email: ' A@Example.org ', full_name: 'Kim', role: 'student' });
  expect(ok.ok).toBe(true); expect(ok.value).toMatchObject({ email: 'a@example.org', lang: 'ko', role: 'student' });
  expect(validateInvite({ email: 'x', full_name: 'K', role: 'student' }).ok).toBe(false);
  expect(validateInvite({ email: 'a@b.co', full_name: 'K', role: 'parent' }).ok).toBe(false);   // no parents in this project
  expect(validateInvite({ email: 'a@b.co', full_name: '', role: 'admin' }).ok).toBe(false);
  expect(validateInvite({ email: 'a@b.co', full_name: 'K', role: 'admin', lang: 'zh' }).ok).toBe(false);
  expect(validateInvite(null).ok).toBe(false);
});
test('dashboard single-file invite function is up to date and self-contained', async () => {
  const { build } = await import('../supabase/build-dashboard-function.mjs');
  const fs = require('fs'); const built = build();
  expect(fs.readFileSync(__dirname + '/../supabase/dashboard/invite-user.ts', 'utf8')).toBe(built);   // run: node supabase/build-dashboard-function.mjs
  expect(built).not.toMatch(/from '\.\/validate\.mjs'/); expect(built).not.toMatch(/^export /m);
  expect(built).toContain('function validateInvite');
});

test('submit-application validation: required fields, normalisation, no extra keys', async () => {
  const { validateApplication: v } = await import('../supabase/functions/submit-application/validate.mjs');
  const good = { answers: { full_name: ' Kim Minjun ', email: ' Minjun@Example.ORG ', church: 'Grace Church', ministry_area: 'missions', agree: true, password: 'x', extra: 'y' }, lang: 'en', token: 't' };
  const r = v(good); expect(r.ok).toBe(true);
  expect(r.value.answers).toEqual({ full_name: 'Kim Minjun', email: 'minjun@example.org', church: 'Grace Church', ministry_area: 'missions', agree: true });   // unknown keys are dropped
  expect(v({ ...good, token: '' }).ok).toBe(false);                                                // captcha token required
  expect(v({ ...good, answers: { ...good.answers, agree: false } }).ok).toBe(false);
  expect(v({ ...good, answers: { ...good.answers, email: 'nope' } }).ok).toBe(false);
  expect(v({ ...good, answers: { ...good.answers, church: '' } }).ok).toBe(false);
  expect(v({ ...good, answers: { ...good.answers, ministry_area: 'astronaut' } }).ok).toBe(false);
  expect(v({ ...good, answers: { ...good.answers, full_name: 'x'.repeat(121) } }).ok).toBe(false);
  expect(v({ ...good, lang: 'zh' }).ok).toBe(false);
  expect(v(null).ok).toBe(false); expect(v({ token: 't' }).ok).toBe(false);
});
test('dashboard single-file submit-application function is up to date and self-contained', async () => {
  const { build } = await import('../supabase/build-dashboard-function.mjs');
  const fs = require('fs'); const built = build('submit-application');
  expect(fs.readFileSync(__dirname + '/../supabase/dashboard/submit-application.ts', 'utf8')).toBe(built);   // run: node supabase/build-dashboard-function.mjs
  expect(built).not.toMatch(/from '\.\/validate\.mjs'/); expect(built).not.toMatch(/^export /m); expect(built).toContain('function validateApplication');
});
