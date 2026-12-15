-- Security advisor fixes after the first deploy (2026-12-05):
--   * trigger functions get a fixed search_path
--   * trigger functions are not callable through the REST API (/rpc) by anyone;
--     triggers still run them. The policy helpers (my_role, is_admin, …) stay
--     executable by signed-in users because RLS policies call them; they only
--     answer questions about the caller (auth.uid()).
alter function public.touch_updated_at() set search_path = public;
alter function public.doc_request_flow() set search_path = public;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_user_role_change() from public, anon, authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;
revoke execute on function public.doc_request_flow() from public, anon, authenticated;
