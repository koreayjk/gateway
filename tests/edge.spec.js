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
