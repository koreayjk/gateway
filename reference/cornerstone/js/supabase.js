// Supabase client (project "cornerstone", created 2026-12-05). Loaded by the portal and the Student Life page.
// Both are public by design: every table is protected by Row Level Security
// (supabase/migrations). NEVER put the service-role key here or anywhere in this repo.
//
// Usage (step 4+):  const sb = await getSupabase();  const { data } = await sb.from('announcements').select();
window.CCA_SUPABASE = {
  url: '',   // TODO: the new Gateway Supabase project URL
  anonKey: '',   // TODO: the new project's publishable key
  // Cloudflare Turnstile site key for the online application (public by design; its secret lives in
  // the submit-application Edge Function's secrets as TURNSTILE_SECRET). Widget "Cornerstone application",
  // hostnames koreayjk.github.io and cornerstone-christian-academy.com (the school's domain).
  turnstileSiteKey: ''   // TODO: a new Turnstile widget for the Gateway domain
};

let supabasePromise = null;
function getSupabase() {
  const { url, anonKey } = window.CCA_SUPABASE;
  if (!url || !anonKey) return Promise.reject(new Error('Supabase is not configured yet (js/supabase.js)'));
  // loaded on first use; version pinned
  if (!supabasePromise) {
    supabasePromise = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm')
      .then(({ createClient }) => createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } }));
  }
  return supabasePromise;
}

// Public school calendar (rows with is_public; RLS lets anyone read them). Used by the
// website's calendar and the portal. Plain fetch, so the website never loads supabase-js.
// Resolves to the rows, or null when Supabase can't be reached (callers keep their built-in dates).
function loadPublicEvents() {
  const { url, anonKey } = window.CCA_SUPABASE;
  if (!url || !anonKey || typeof fetch !== 'function') return Promise.resolve(null);
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl && setTimeout(() => ctl.abort(), 8000);
  return fetch(`${url}/rest/v1/events?select=id,title,note,translations,starts_on,ends_on,start_time,kind&is_public=eq.true&order=starts_on,kind`,
    { headers: { apikey: anonKey }, signal: ctl && ctl.signal })
    .then(r => r.ok ? r.json() : null)
    .then(rows => Array.isArray(rows) && rows.length ? rows : null)
    .catch(() => null)
    .finally(() => timer && clearTimeout(timer));
}
// a row's text in the current language (translations: {"ko": {"title", "note"}, ...})
const eventText = (row, field, lang) => (row.translations && row.translations[lang] && row.translations[lang][field]) || row[field] || '';

// Online application (forms/): filed for the office without signing in, through the submit-application
// Edge Function, which checks the captcha token and saves it; the office sees it on the portal's
// admissions board. Resolves to true or false.
function submitApplication(answers, lang, token) {
  const { url, anonKey } = window.CCA_SUPABASE;
  if (!url || !anonKey || !token || typeof fetch !== 'function') return Promise.resolve(false);
  return fetch(`${url}/functions/v1/submit-application`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ answers, lang, token })
  }).then(r => r.ok).catch(() => false);
}
