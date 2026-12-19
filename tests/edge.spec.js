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
  const good = { answers: { full_name: ' Kim Minjun ', email: ' Minjun@Example.ORG ', church: 'Grace Church', ministry_area: 'missions', agree: true, ethics: true, birth_date: '1990-05-01', years_christian: '5', pastor_name: 'Pastor Lee', pastor_email: 'P@Example.org', ref1_name: 'R', ref1_contact: 'r@example.org', password: 'x', extra: 'y' }, lang: 'en', token: 't' };
  const r = v(good); expect(r.ok).toBe(true);
  expect(r.value.answers).toEqual({ full_name: 'Kim Minjun', email: 'minjun@example.org', church: 'Grace Church', ministry_area: 'missions', agree: true, ethics: true, birth_date: '1990-05-01', years_christian: 5, pastor_name: 'Pastor Lee', pastor_email: 'p@example.org', enrollment_type: 'credit', ref1_name: 'R', ref1_contact: 'r@example.org' });   // unknown keys are dropped
  expect(v({ ...good, token: '' }).ok).toBe(false);                                                // captcha token required
  expect(v({ ...good, answers: { ...good.answers, agree: false } }).ok).toBe(false);
  expect(v({ ...good, answers: { ...good.answers, email: 'nope' } }).ok).toBe(false);
  expect(v({ ...good, answers: { ...good.answers, church: '' } }).ok).toBe(false);
  expect(v({ ...good, answers: { ...good.answers, ministry_area: 'astronaut' } }).ok).toBe(false);
  expect(v({ ...good, answers: { ...good.answers, full_name: 'x'.repeat(121) } }).ok).toBe(false);
  expect(v({ ...good, lang: 'zh' }).ok).toBe(false);
  const bad = o => v({ ...good, answers: { ...good.answers, ...o } }).ok;
  const y = new Date().getUTCFullYear(); expect(bad({ birth_date: (y - 17) + '-01-01' })).toBe(false); expect(bad({ birth_date: 'nope' })).toBe(false);   // 18 or older
  expect(bad({ years_christian: '0' })).toBe(false); expect(bad({ years_christian: '' })).toBe(false); expect(bad({ pastor_email: 'x' })).toBe(false); expect(bad({ pastor_name: '' })).toBe(false);
  expect(bad({ ethics: false })).toBe(false); expect(bad({ ref1_contact: '' })).toBe(false); expect(bad({ ref2_name: 'Only name' })).toBe(false); expect(bad({ enrollment_type: 'vip' })).toBe(false);
  expect(bad({ enrollment_type: 'audit', other_school: 'Center X', ref2_name: 'R2', ref2_contact: 'r2@example.org' })).toBe(true);
  expect(v(null).ok).toBe(false); expect(v({ token: 't' }).ok).toBe(false);
});
test('dashboard single-file submit-application function is up to date and self-contained', async () => {
  const { build } = await import('../supabase/build-dashboard-function.mjs');
  const fs = require('fs'); const built = build('submit-application');
  expect(fs.readFileSync(__dirname + '/../supabase/dashboard/submit-application.ts', 'utf8')).toBe(built);   // run: node supabase/build-dashboard-function.mjs
  expect(built).not.toMatch(/from '\.\/validate\.mjs'/); expect(built).not.toMatch(/^export /m); expect(built).toContain('function validateApplication');
});

test('create-protected-student: validation and the single-file build', async () => {
  const { validateProtected } = await import('../supabase/functions/create-protected-student/validate.mjs');
  const ok = validateProtected({ student_no: ' mm-2701 ', full_name: 'Student A', password: 'longenough1' });
  expect(ok.ok).toBe(true); expect(ok.value).toMatchObject({ student_no: 'MM-2701', email: 'mm-2701@id.example.org' });
  expect(validateProtected({ student_no: 'a', full_name: 'x', password: 'longenough1' }).ok).toBe(false);
  expect(validateProtected({ student_no: 'MM', full_name: 'x', password: 'longenough1' }).ok).toBe(false);
  expect(validateProtected({ student_no: 'MM-2701', full_name: '', password: 'longenough1' }).ok).toBe(false);
  expect(validateProtected({ student_no: 'MM-2701', full_name: 'x', password: 'short' }).ok).toBe(false);
  expect(validateProtected({ student_no: 'MM 27', full_name: 'x', password: 'longenough1' }).ok).toBe(false);
  const { build } = await import('../supabase/build-dashboard-function.mjs'); const fs = require('fs'); const built = build('create-protected-student');
  expect(fs.readFileSync(__dirname + '/../supabase/dashboard/create-protected-student.ts', 'utf8')).toBe(built);
  expect(built).not.toMatch(/from '\.\/validate\.mjs'/); expect(built).not.toMatch(/^export /m);
});
