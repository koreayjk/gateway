// Supabase Edge Function: the academic office creates a PROTECTED student account that needs no e-mail, phone or address.
// The student signs in with the student number and a password (the portal maps the number to an internal address).
// Deploy:  supabase functions deploy create-protected-student   (Verify JWT off is fine: the caller is checked below)
// Call from the portal (signed in as office staff):
//   await sb.functions.invoke('create-protected-student', { body: { student_no, full_name, password } })
// Flow: verify the caller is an active admin -> auth.admin.createUser (confirmed, role student) -> student_records row with protected = true.
// The service-role key stays inside this function; it never reaches the browser or the repo.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { validateProtected } from './validate.mjs';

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
  const url = Deno.env.get('SUPABASE_URL')!, anonKey = Deno.env.get('SUPABASE_ANON_KEY')!, serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const caller = createClient(url, anonKey, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return json({ error: 'sign in first' }, 401);
  const { data: me } = await caller.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (me?.role !== 'admin') return json({ error: 'only the academic office can do this' }, 403);

  const parsed = validateProtected(await req.json().catch(() => null));
  if (!parsed.ok) return json({ error: 'invalid request', details: parsed.errors }, 400);
  const v = parsed.value;

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: taken } = await admin.from('student_records').select('student_id').eq('student_no', v.student_no).maybeSingle();
  if (taken) return json({ error: 'this student number is already used' }, 409);
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: v.email, password: v.password, email_confirm: true,
    user_metadata: { full_name: v.full_name, lang: 'en' }, app_metadata: { role: 'student' }
  });
  if (createError || !created?.user) {
    const exists = /already|registered|exists/i.test(createError?.message ?? '');
    return json({ error: exists ? 'this student number already has an account' : 'could not create the account' }, exists ? 409 : 502);
  }
  const { error: recError } = await admin.from('student_records').insert({ student_id: created.user.id, student_no: v.student_no, protected: true });
  if (recError) { await admin.auth.admin.deleteUser(created.user.id); return json({ error: 'could not create the student record' }, 500); }
  return json({ user_id: created.user.id, student_no: v.student_no });
});
