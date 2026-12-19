-- Obsidiuss Hub — User Profiles (Avatars & Bios), Groups, and Real-Time Chat Schema
-- Leaves public.inquiries, public.public_uploads, public.upload_likes, and public.saved_uploads untouched.
-- Paste into a blank Supabase SQL Editor tab:
-- https://supabase.com/dashboard/project/zxgpwbprvkyvgfvdiqmk/sql/new

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Member' check (char_length(trim(display_name)) between 1 and 40),
  avatar_url text not null default '',
  bio text not null default '' check (char_length(bio) <= 300),
  role text not null default 'member' check (role in ('member', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_display_name on public.profiles (lower(display_name));

alter table public.profiles enable row level security;

drop policy if exists "Anyone can view profiles" on public.profiles;
create policy "Anyone can view profiles"
  on public.profiles
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create table if not exists public.chat_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 60),
  slug text not null unique,
  description text not null default '' check (char_length(description) <= 400),
  avatar_url text not null default '',
  kind text not null default 'group' check (kind in ('group', 'dm')),
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  invite_code text unique,
  dm_key text unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_chat_groups_kind_visibility on public.chat_groups (kind, visibility);
create index if not exists idx_chat_groups_updated_at on public.chat_groups (updated_at desc);

create table if not exists public.chat_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.chat_groups (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'moderator', 'member')),
  joined_at timestamptz not null default now(),
  unique (group_id, user_id)
);

create index if not exists idx_chat_group_members_group_id on public.chat_group_members (group_id);
create index if not exists idx_chat_group_members_user_id on public.chat_group_members (user_id);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.chat_groups (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 2000),
  attachment_url text not null default '',
  attachment_name text not null default '',
  reply_to_id uuid references public.chat_messages (id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  check (char_length(trim(body)) > 0 or char_length(trim(attachment_url)) > 0)
);

create index if not exists idx_chat_messages_group_created on public.chat_messages (group_id, created_at desc);
create index if not exists idx_chat_messages_user_id on public.chat_messages (user_id);

create or replace function public.is_group_member(target_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.chat_group_members
    where group_id = target_group_id
      and user_id = auth.uid()
  );
$$;

alter table public.chat_groups enable row level security;
alter table public.chat_group_members enable row level security;
alter table public.chat_messages enable row level security;

drop policy if exists "View public or joined groups" on public.chat_groups;
create policy "View public or joined groups"
  on public.chat_groups
  for select
  to anon, authenticated
  using (
    (kind = 'group' and visibility = 'public')
    or auth.uid() = created_by
    or public.is_group_member(id)
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

drop policy if exists "Authenticated users can create groups" on public.chat_groups;
create policy "Authenticated users can create groups"
  on public.chat_groups
  for insert
  to authenticated
  with check (auth.uid() = created_by);

drop policy if exists "Owners or admin can update groups" on public.chat_groups;
create policy "Owners or admin can update groups"
  on public.chat_groups
  for update
  to authenticated
  using (
    auth.uid() = created_by
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  )
  with check (
    auth.uid() = created_by
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

drop policy if exists "Owners or admin can delete groups" on public.chat_groups;
create policy "Owners or admin can delete groups"
  on public.chat_groups
  for delete
  to authenticated
  using (
    auth.uid() = created_by
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

drop policy if exists "View members of accessible groups" on public.chat_group_members;
create policy "View members of accessible groups"
  on public.chat_group_members
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.chat_groups g
      where g.id = group_id
        and g.kind = 'group'
        and g.visibility = 'public'
    )
    or public.is_group_member(group_id)
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

drop policy if exists "Users can join groups" on public.chat_group_members;
create policy "Users can join groups"
  on public.chat_group_members
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    or exists (
      select 1 from public.chat_groups g
      where g.id = group_id
        and (g.created_by = auth.uid() or g.kind = 'dm')
    )
  );

drop policy if exists "Users can leave or owners remove members" on public.chat_group_members;
create policy "Users can leave or owners remove members"
  on public.chat_group_members
  for delete
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.chat_groups g
      where g.id = group_id and g.created_by = auth.uid()
    )
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

drop policy if exists "View messages in accessible groups" on public.chat_messages;
create policy "View messages in accessible groups"
  on public.chat_messages
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.chat_groups g
      where g.id = group_id
        and g.kind = 'group'
        and g.visibility = 'public'
    )
    or public.is_group_member(group_id)
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

drop policy if exists "Members can post messages" on public.chat_messages;
create policy "Members can post messages"
  on public.chat_messages
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      exists (
        select 1 from public.chat_groups g
        where g.id = group_id
          and g.kind = 'group'
          and g.visibility = 'public'
      )
      or public.is_group_member(group_id)
      or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
    )
  );

drop policy if exists "Authors or admin can edit messages" on public.chat_messages;
create policy "Authors or admin can edit messages"
  on public.chat_messages
  for update
  to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  )
  with check (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

drop policy if exists "Authors or admin can delete messages" on public.chat_messages;
create policy "Authors or admin can delete messages"
  on public.chat_messages
  for delete
  to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

-- Seed default public community room
insert into public.chat_groups (name, slug, description, kind, visibility, created_by)
values (
  'General',
  'general',
  'Main community lobby for software discussions, releases, and help.',
  'group',
  'public',
  null
)
on conflict (slug) do nothing;
