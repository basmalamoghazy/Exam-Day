-- Exam Day database. Paste all of this into Supabase > SQL Editor and press Run.
-- It is safe to run again.

-- One row for each student, holding their whole plan.
create table if not exists public.plans (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data       jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 2000000),
  revision   integer not null default 1,
  updated_at timestamptz not null default now()
);

-- The database counts the versions, so an old copy on one device can't overwrite a newer one.
create or replace function public.next_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end $$;

create or replace trigger plans_revision before update on public.plans
for each row execute function public.next_revision();

-- Row level security: every student can reach only their own row.
-- This is what protects the data. The key inside the website is public.
alter table public.plans enable row level security;

drop policy if exists "read own plan" on public.plans;
create policy "read own plan" on public.plans for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "create own plan" on public.plans;
create policy "create own plan" on public.plans for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "change own plan" on public.plans;
create policy "change own plan" on public.plans for update to authenticated
using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Students can write the plan itself, never the owner or the version.
revoke all on public.plans from anon, authenticated;
grant select, insert (data), update (data) on public.plans to authenticated;

-- "Delete my account" in Settings. Deletes only the person asking, and their plan with it.
create or replace function public.delete_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
