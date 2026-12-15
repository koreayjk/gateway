// Supabase Edge Function: the academic office invites a student, professor or office user.
// Deploy:  supabase functions deploy invite-user
// Secrets: SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase;
//          set PORTAL_URL (e.g. https://<domain>/portal/) and optionally ALLOWED_ORIGIN.
// Call from the portal (signed in as office staff):
//   await sb.functions.invoke('invite-user', { body: { email, full_name, full_name_ko, role, lang } })
//
// Flow: verify the caller is an active admin -> inviteUserByEmail (Supabase sends the email, see
// templates/invite.html) -> set app_metadata.role (the on_auth_user_role_changed trigger creates the
// profile). The service-role key stays inside this function; it never reaches the browser or the repo.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { validateInvite } from './validate.mjs';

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

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // 1. who is calling? Use their own JWT, so RLS applies to this lookup (inactive accounts see nothing).
  const caller = createClient(url, anonKey, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return json({ error: 'sign in first' }, 401);
  const { data: me } = await caller.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (me?.role !== 'admin') return json({ error: 'only the academic office can invite' }, 403);

  // 2. validate
  const parsed = validateInvite(await req.json().catch(() => null));
  if (!parsed.ok) return json({ error: 'invalid request', details: parsed.errors }, 400);
  const inv = parsed.value;

  // 3. invite (the email is sent in the invitee's language — see templates/invite.html)
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: created, error: inviteError } = await admin.auth.admin.inviteUserByEmail(inv.email, {
    data: { full_name: inv.full_name, full_name_ko: inv.full_name_ko, lang: inv.lang },
    redirectTo: Deno.env.get('PORTAL_URL') ?? undefined
  });
  if (inviteError || !created?.user) {
    const exists = /already|registered|exists/i.test(inviteError?.message ?? '');
    return json({ error: exists ? 'this email already has an account' : 'invitation failed' }, exists ? 409 : 502);
  }
  // 4. role -> profile (trigger)
  const { error: roleError } = await admin.auth.admin.updateUserById(created.user.id, { app_metadata: { role: inv.role } });
  if (roleError) return json({ error: 'invited, but setting the role failed', user_id: created.user.id }, 500);
  return json({ user_id: created.user.id, email: inv.email, role: inv.role });
});
