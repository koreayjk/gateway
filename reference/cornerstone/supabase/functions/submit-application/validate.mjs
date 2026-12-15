// Input check for submit-application (plain JS, so the Playwright suite can test it too).
// Returns { ok: true, value } or { ok: false, errors }. Bank numbers are dropped, never stored.
const LANGS = ['en', 'ko', 'zh', 'es'];
const GRADE = /^(PK|K|[1-9]|1[0-2])$/i;

export function validateApplication(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['body must be an object'] };
  const { answers, lang = 'en', token } = input;
  if (typeof token !== 'string' || !token || token.length > 2048) errors.push('captcha token missing');
  if (!LANGS.includes(lang)) errors.push('unknown language');
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return { ok: false, errors: [...errors, 'answers must be an object'] };
  const clean = { ...answers };
  delete clean.routing; delete clean.account;
  const stu = clean.stu;
  if (!Array.isArray(stu) || stu.length < 1 || stu.length > 4) errors.push('one to four students');
  else stu.forEach((s, i) => {
    const name = k => typeof s?.[k] === 'string' && s[k].trim().length >= 1 && s[k].trim().length <= 80;
    if (!name('first') || !name('last')) errors.push(`student ${i + 1}: name`);
    if (!GRADE.test(String(s?.grade ?? '').trim())) errors.push(`student ${i + 1}: grade`);
  });
  if (JSON.stringify(clean).length > 60000) errors.push('application too large');
  return errors.length ? { ok: false, errors } : { ok: true, value: { answers: clean, lang, token } };
}
