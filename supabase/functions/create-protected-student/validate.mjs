// Input validation for the create-protected-student Edge Function (plain JS; also unit-tested in Node).
const ID = /^[A-Za-z0-9][A-Za-z0-9-]{2,19}$/;
/** @param {any} body */
export function validateProtected(body) {
  const errors = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, errors: ['body must be a JSON object'] };
  const student_no = typeof body.student_no === 'string' ? body.student_no.trim().toUpperCase() : '';
  const full_name = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!ID.test(student_no)) errors.push('student_no must be 3-20 letters, digits or hyphens');
  if (!full_name || full_name.length > 120) errors.push('full_name is required (max 120 characters); a nickname or code is fine');
  if (password.length < 10 || password.length > 72) errors.push('password must be 10-72 characters');
  return errors.length ? { ok: false, errors } : { ok: true, value: { student_no, full_name, password, email: idEmail(student_no) } };
}
function idEmail(no) { return no.trim().toLowerCase() + '@id.example.org' }   // login id -> the account's e-mail (never delivered); js/portal/core.js uses the same rule
