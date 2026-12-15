// Input validation for the invite-user Edge Function. Plain JS with no dependencies, so the same
// file runs in Deno (Supabase) and is unit-tested in Node (tests/edge.spec.js).
export const ROLES = ['student', 'professor', 'admin'];
export const LANGS = ['ko', 'en'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Returns { ok: true, value } with a normalised invitation, or { ok: false, errors }.
 * @param {any} body
 * @returns {{ ok: true, value: { email: string, full_name: string, full_name_ko: string, role: string, lang: string } } | { ok: false, errors: string[] }}
 */
export function validateInvite(body) {
  const errors = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, errors: ['body must be a JSON object'] };
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const fullNameKo = typeof body.full_name_ko === 'string' ? body.full_name_ko.trim() : '';
  const role = body.role;
  const lang = body.lang == null ? 'ko' : body.lang;
  if (!EMAIL.test(email) || email.length > 254) errors.push('email is invalid');
  if (!fullName || fullName.length > 120) errors.push('full_name is required (max 120 characters)');
  if (fullNameKo.length > 120) errors.push('full_name_ko is too long');
  if (!ROLES.includes(role)) errors.push(`role must be one of ${ROLES.join(', ')}`);
  if (!LANGS.includes(lang)) errors.push(`lang must be one of ${LANGS.join(', ')}`);
  return errors.length ? { ok: false, errors } : { ok: true, value: { email, full_name: fullName, full_name_ko: fullNameKo, role, lang } };
}
