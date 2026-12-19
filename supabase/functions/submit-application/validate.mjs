// Input validation for the submit-application Edge Function. Plain JS, no dependencies: the same file runs in Deno
// (Supabase) and is unit-tested in Node (tests/edge.spec.js).
export const LANGS = ['ko', 'en'];
export const ENROLL = ['credit', 'audit'];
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
  const birth_date = str(a.birth_date, 10), years_christian = a.years_christian === '' || a.years_christian == null ? null : Number(a.years_christian),
    pastor_name = str(a.pastor_name, 120), pastor_email = str(a.pastor_email, 254).toLowerCase(), enrollment_type = str(a.enrollment_type, 10) || 'credit',
    other_school = str(a.other_school, 200), ref1_name = str(a.ref1_name, 120), ref1_contact = str(a.ref1_contact, 254), ref2_name = str(a.ref2_name, 120), ref2_contact = str(a.ref2_contact, 254);
  const lang = body.lang == null ? 'ko' : body.lang;
  const token = typeof body.token === 'string' ? body.token : '';
  if (!full_name || full_name.length > 120) errors.push('full_name is required (max 120 characters)');
  if (!EMAIL.test(email) || email.length > 254) errors.push('email is invalid');
  if (!church || church.length > 200) errors.push('church is required (max 200 characters)');
  if (phone.length > 40) errors.push('phone is too long');
  if (country.length > 80) errors.push('country is too long');
  if (ministry_area && !MINISTRY.includes(ministry_area)) errors.push(`ministry_area must be one of ${MINISTRY.join(', ')}`);
  if (statement.length > 4000) errors.push('statement is too long');
  const bd = /^\d{4}-\d{2}-\d{2}$/.test(birth_date) ? new Date(birth_date + 'T00:00:00Z') : null;
  if (!bd || Number.isNaN(bd.getTime())) errors.push('birth_date is required (YYYY-MM-DD)');
  else { const now = new Date(), age = now.getUTCFullYear() - bd.getUTCFullYear() - (now < new Date(Date.UTC(now.getUTCFullYear(), bd.getUTCMonth(), bd.getUTCDate())) ? 1 : 0);
    if (age < 18) errors.push('applicants must be 18 or older (exceptions go through the office)'); if (age > 110) errors.push('birth_date is not valid'); }
  if (years_christian === null || !Number.isInteger(years_christian) || years_christian < 1 || years_christian > 100) errors.push('years_christian must be a whole number, at least 1');
  if (!pastor_name) errors.push('pastor_name is required');
  if (!EMAIL.test(pastor_email)) errors.push('pastor_email is invalid');
  if (!ENROLL.includes(enrollment_type)) errors.push(`enrollment_type must be one of ${ENROLL.join(', ')}`);
  if (!ref1_name || !ref1_contact) errors.push('at least one reference (name and contact) is required');
  if ((ref2_name && !ref2_contact) || (!ref2_name && ref2_contact)) errors.push('the second reference needs both name and contact');
  if (a.ethics !== true) errors.push('the Ethical Conduct Standard must be accepted');
  if (a.agree !== true) errors.push('the eligibility statement must be confirmed');
  if (!LANGS.includes(lang)) errors.push(`lang must be one of ${LANGS.join(', ')}`);
  if (!token || token.length > 4096) errors.push('captcha token is missing');
  if (errors.length) return { ok: false, errors };
  const answers = { full_name, email, church, agree: true, ethics: true, birth_date, years_christian, pastor_name, pastor_email, enrollment_type, ref1_name, ref1_contact };
  if (other_school) answers.other_school = other_school; if (ref2_name) { answers.ref2_name = ref2_name; answers.ref2_contact = ref2_contact; }
  if (phone) answers.phone = phone; if (country) answers.country = country; if (ministry_area) answers.ministry_area = ministry_area; if (statement) answers.statement = statement;
  return { ok: true, value: { answers, lang, token } };
}
