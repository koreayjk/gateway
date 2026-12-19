// The website's online application: captcha (Cloudflare Turnstile) → Edge Function `submit-application` → the office's admissions board.
// Nothing is stored in the browser. The function (not this file) enforces the captcha, validation and rate limit.
(() => {
  const cfg = window.GW_SUPABASE || {}, form = document.getElementById('appform'); if (!form) return;
  const ko = () => document.documentElement.lang !== 'en', T = (k, e) => ko() ? k : e;
  const msg = document.getElementById('appmsg'), btn = document.getElementById('appbtn'); let token = '', widget = null;
  const say = (k, e, bad = true) => { msg.textContent = T(k, e); msg.style.color = bad ? '#a52d26' : '#17794f' };
  if (!cfg.turnstileSiteKey) { btn.disabled = true; say('온라인 접수는 아직 열리지 않았습니다. 입학 사무실로 문의해 주세요 [확인].', 'Online applications are not open yet — please contact the admissions office [confirm].', false) }
  else {
    const go = () => { widget = window.turnstile.render('#ts', { sitekey: cfg.turnstileSiteKey, callback: t => { token = t }, 'expired-callback': () => { token = '' }, 'error-callback': () => { token = '' } }) };
    if (window.turnstile) go(); else { const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true; s.onload = go; document.head.appendChild(s) }
  }
  form.addEventListener('submit', async e => {
    e.preventDefault(); const d = new FormData(form);
    if (!form.checkValidity()) { form.reportValidity(); return }
    if (!token) return say('자동 입력 방지 확인을 완료해 주세요.', 'Please complete the captcha.');
    const answers = { full_name: d.get('full_name'), email: d.get('email'), church: d.get('church'), agree: d.get('agree') === 'on', phone: d.get('phone'), country: d.get('country'), ministry_area: d.get('ministry_area'), statement: d.get('statement'), ethics: d.get('ethics') === 'on' };
    ['birth_date', 'years_christian', 'pastor_name', 'pastor_email', 'enrollment_type', 'other_school', 'ref1_name', 'ref1_contact', 'ref2_name', 'ref2_contact'].forEach(k => { answers[k] = d.get(k) });
    Object.keys(answers).forEach(k => { if (answers[k] === '') delete answers[k] });
    btn.disabled = true; say('보내는 중…', 'Sending…', false);
    try {
      const r = await fetch(cfg.url + '/functions/v1/submit-application', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.anonKey }, body: JSON.stringify({ answers, lang: ko() ? 'ko' : 'en', token }) });
      if (r.ok) { form.style.display = 'none'; const dn = document.getElementById('appdone'); dn.hidden = false; dn.style.display = 'block'; return }
      token = ''; if (widget !== null && window.turnstile) window.turnstile.reset(widget);
      if (r.status === 429) say('요청이 많습니다. 잠시 후 다시 시도해 주세요.', 'Too many applications right now — please try again later.');
      else if (r.status === 403) say('자동 입력 방지 확인에 실패했습니다. 다시 시도해 주세요.', 'Captcha failed — please try again.');
      else if (r.status === 503) say('온라인 접수는 아직 열리지 않았습니다.', 'Online applications are not open yet.');
      else if (r.status === 400) say('입력 내용을 확인해 주세요.', 'Please check your answers.');
      else say('접수하지 못했습니다. 잠시 후 다시 시도해 주세요.', 'Could not submit — please try again shortly.');
    } catch { say('네트워크 오류입니다. 다시 시도해 주세요.', 'Network error — please try again.') }
    finally { btn.disabled = false }
  });
})();
