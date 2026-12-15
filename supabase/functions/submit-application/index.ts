// Supabase Edge Function: the website's Application for Admission (forms/) files an application.
// Deploy:  supabase functions deploy submit-application --no-verify-jwt   (families are not signed in)
// Secrets: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase; set TURNSTILE_SECRET
//          (Cloudflare Turnstile secret key) in the dashboard (Edge Functions → Secrets), never in the repo.
// Call:    POST /functions/v1/submit-application  { answers, lang, token }   (token from the Turnstile widget)
//
// Flow: verify the captcha with Cloudflare -> validate -> insert into applications with the service role
// (the table has no insert grant for anon or signed-in users, so the captcha cannot be skipped).
// The database trigger puts each student on the office's admissions board.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { validateApplication } from './validate.mjs';

const cors = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'use POST' }, 405);

  const parsed = validateApplication(await req.json().catch(() => null));
  if (!parsed.ok) return json({ error: 'invalid application', details: parsed.errors }, 400);
  const { answers, lang, token } = parsed.value;

  // 1. the captcha (Cloudflare Turnstile); a token works once and for five minutes
  const secret = Deno.env.get('TURNSTILE_SECRET');
  if (!secret) return json({ error: 'captcha not configured' }, 503);
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (ip) form.append('remoteip', ip);
  const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form })
    .then(r => r.json()).catch(() => null);
  if (!check?.success) return json({ error: 'captcha failed' }, 403);

  // 2. file it (service role: the only way in)
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await admin.from('applications').insert({ answers, lang });
  if (error) {
    if (error.code === '54000') return json({ error: 'too many applications, try again later' }, 429);
    if (error.code === '23514') return json({ error: 'invalid application' }, 400);
    return json({ error: 'could not save' }, 500);
  }
  return json({ ok: true });
});
