// Supabase client for project "gateway" (dedicated project — never shared with other apps).
// URL and publishable key are public by design: every table is protected by Row Level Security
// (supabase/migrations). NEVER put the service-role key here or anywhere in this repo.
window.GW_SUPABASE = {
  url: 'https://gvgduqmqcducfqlzbbei.supabase.co',
  anonKey: 'sb_publishable_SK9hq17XEkqqud8pEowkOA_BwiL-80V',
  // Cloudflare Turnstile SITE key (public by design) for the online application. Empty = the form says "not open yet".
  turnstileSiteKey: ''
};
let supabasePromise = null;
function getSupabase() {
  const { url, anonKey } = window.GW_SUPABASE;
  if (!url || !anonKey) return Promise.reject(new Error('Supabase is not configured (js/supabase.js)'));
  if (!supabasePromise) { // loaded on first use; version pinned
    supabasePromise = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm')
      .then(({ createClient }) => createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }));
  }
  return supabasePromise;
}
