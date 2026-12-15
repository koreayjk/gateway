// Input validation for the submit-application Edge Function. Plain JS, no dependencies: the same file runs in Deno
// (Supabase) and is unit-tested in Node (tests/edge.spec.js).
export const LANGS = ['ko', 'en'];
export const MINISTRY = ['preaching', 'missions', 'leadership', 'discipleship', 'youth', 'other'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max + 1) : '');

/**
 * Returns { ok: true, value: { answers, lang, token } } or { ok: false, errors }.
 * @param {any} body
 */
export function validateApplication(body) {
  const errors = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, errors: ['body must be a JSON object'] };
  const a = body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers) ? body.answers : null;
  if (!a) return { ok: false, errors: ['answers must be an object'] };
  const full_name = str(a.full_name, 120), email = str(a.email, 254).toLowerCase(), phone = str(a.phone, 40), country = str(a.country, 80),
    church = str(a.church, 200), ministry_area = str(a.ministry_area, 60), statement = str(a.statement, 4000);
  const lang = body.lang == null ? 'ko' : body.lang;
  const token = typeof body.token === 'string' ? body.token : '';
  if (!full_name || full_name.length > 120) errors.push('full_name is required (max 120 characters)');
  if (!EMAIL.test(email) || email.length > 254) errors.push('email is invalid');
  if (!church || church.length > 200) errors.push('church is required (max 200 characters)');
  if (phone.length > 40) errors.push('phone is too long');
  if (country.length > 80) errors.push('country is too long');
  if (ministry_area && !MINISTRY.includes(ministry_area)) errors.push(`ministry_area must be one of ${MINISTRY.join(', ')}`);
  if (statement.length > 4000) errors.push('statement is too long');
  if (a.agree !== true) errors.push('the eligibility statement must be confirmed');
  if (!LANGS.includes(lang)) errors.push(`lang must be one of ${LANGS.join(', ')}`);
  if (!token || token.length > 4096) errors.push('captcha token is missing');
  if (errors.length) return { ok: false, errors };
  const answers = { full_name, email, church, agree: true };
  if (phone) answers.phone = phone; if (country) answers.country = country; if (ministry_area) answers.ministry_area = ministry_area; if (statement) answers.statement = statement;
  return { ok: true, value: { answers, lang, token } };
}
