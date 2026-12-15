-- Applications now arrive only through the submit-application Edge Function, which checks a
-- Cloudflare Turnstile captcha and inserts with the service role. Nobody inserts directly.
drop policy applications_submit on public.applications;
revoke insert on public.applications from anon, authenticated;
