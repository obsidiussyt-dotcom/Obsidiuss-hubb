-- Obsidiuss Hub — Chat Mutes Table & Profile Role Tamper Protection
-- Safe additive migration: leaves all existing tables and data untouched.
-- Paste into a blank Supabase SQL Editor tab:
-- https://supabase.com/dashboard/project/zxgpwbprvkyvgfvdiqmk/sql/new

-- 1. Prevent non-admin users from self-promoting profiles.role to 'admin'
create or replace function public.guard_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  jwt_role text := coalesce(auth.jwt() ->> 'role', '');
  jwt_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  -- Service role and owner admin email may manage roles freely
  if jwt_role = 'service_role' or jwt_email = 'obsidiussyt@gmail.com' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.role := 'member';
    return new;
  end if;

  if tg_op = 'UPDATE' and new.role is distinct from old.role then
    raise exception 'Only administrators can change member roles.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_profile_role_change on public.profiles;
create trigger trg_guard_profile_role_change
  before insert or update on public.profiles
  for each row
  execute function public.guard_profile_role_change();

-- 2. Dedicated chat_mutes table (group_id NULL = muted across all chat rooms)
create table if not exists public.chat_mutes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  group_id uuid references public.chat_groups (id) on delete cascade,
  reason text not null default '' check (char_length(reason) <= 300),
  muted_by uuid references auth.users (id) on delete set null,
  muted_until timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_mutes_user_id on public.chat_mutes (user_id);
create index if not exists idx_chat_mutes_group_id on public.chat_mutes (group_id);

alter table public.chat_mutes enable row level security;

drop policy if exists "Users read own mutes or admin reads all" on public.chat_mutes;
create policy "Users read own mutes or admin reads all"
  on public.chat_mutes
  for select
  to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

drop policy if exists "Admin manage chat_mutes insert" on public.chat_mutes;
create policy "Admin manage chat_mutes insert"
  on public.chat_mutes
  for insert
  to authenticated
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');

drop policy if exists "Admin manage chat_mutes update" on public.chat_mutes;
create policy "Admin manage chat_mutes update"
  on public.chat_mutes
  for update
  to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');

drop policy if exists "Admin manage chat_mutes delete" on public.chat_mutes;
create policy "Admin manage chat_mutes delete"
  on public.chat_mutes
  for delete
  to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');
