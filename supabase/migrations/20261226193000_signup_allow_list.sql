-- Only emails in this table can create an account. Supabase Auth runs the function below
-- before it creates a user, once the hook is switched on for the project
-- (Authentication > Hooks). Existing accounts can always sign in.

create table public.allowed_emails (
  email      text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

alter table public.allowed_emails enable row level security;
revoke all on public.allowed_emails from anon, authenticated, service_role;
grant select, insert, delete on public.allowed_emails to service_role;

-- Supabase Auth connects as supabase_auth_admin, which row-level security also covers.
grant usage on schema public to supabase_auth_admin;
grant select on public.allowed_emails to supabase_auth_admin;
create policy allowed_emails_read_for_auth on public.allowed_emails for select
  to supabase_auth_admin using (true);

-- Returning an error object stops the sign-up. An empty object lets it through.
-- The message is matched in apps/web/src/lib/auth-errors.ts.
create function public.require_allowed_email(event jsonb) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select case
    when exists (
      select from public.allowed_emails
       where email = lower(event->'user'->>'email')
    ) then '{}'::jsonb
    else jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'This email is not on the allow list.'))
  end;
$$;

revoke execute on function public.require_allowed_email from public, anon, authenticated, service_role;
-- The service role runs it in tests.
grant execute on function public.require_allowed_email to supabase_auth_admin, service_role;
