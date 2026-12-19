-- Obsidiuss Hub — Supabase Auth, Profiles, Realtime Chat, Direct Messages & Connection Check
-- Safe to run once on your hosted project (zxgpwbprvkyvgfvdiqmk) in SQL Editor or via `supabase db push`.

-- 1. Connection verification table (`todos`)
create table if not exists public.todos (
  id bigint generated always as identity primary key,
  title text not null,
  created_at timestamptz not null default now()
);

alter table public.todos enable row level security;

drop policy if exists "Allow public read of todos" on public.todos;
create policy "Allow public read of todos"
  on public.todos
  for select
  to anon, authenticated
  using (true);

insert into public.todos (title)
select 'Connected to obsidiuss.bond Supabase project'
where not exists (select 1 from public.todos);

-- 2. Public Member Profiles synced from auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  avatar_url text,
  role text not null default 'Member',
  bio text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Public profiles are viewable by everyone" on public.profiles;
create policy "Public profiles are viewable by everyone"
  on public.profiles
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.handle_new_obsidiuss_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, avatar_url, role)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(coalesce(new.email, 'member'), '@', 1)
    ),
    new.raw_user_meta_data ->> 'avatar_url',
    'Member'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_obsidiuss on auth.users;
create trigger on_auth_user_created_obsidiuss
  after insert on auth.users
  for each row execute procedure public.handle_new_obsidiuss_user();

-- 3. Public Realtime Live Chat Channels
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('general', 'minecraft-dev', 'android-hub', 'help-desk')),
  user_id uuid not null references auth.users (id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 80),
  author_role text not null default 'Member',
  content text not null check (char_length(trim(content)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_channel_created
  on public.chat_messages (channel, created_at desc);

alter table public.chat_messages enable row level security;

drop policy if exists "Authenticated or public users can read channel messages" on public.chat_messages;
create policy "Authenticated or public users can read channel messages"
  on public.chat_messages
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Authenticated users can post own channel messages" on public.chat_messages;
create policy "Authenticated users can post own channel messages"
  on public.chat_messages
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own channel messages" on public.chat_messages;
create policy "Users can delete own channel messages"
  on public.chat_messages
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 4. Private 1-on-1 Direct Messages
create table if not exists public.dm_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  sender_name text not null check (char_length(sender_name) between 1 and 80),
  content text not null check (char_length(trim(content)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_dm_messages_participants_created
  on public.dm_messages (sender_id, recipient_id, created_at desc);

alter table public.dm_messages enable row level security;

drop policy if exists "Participants can read direct messages" on public.dm_messages;
create policy "Participants can read direct messages"
  on public.dm_messages
  for select
  to authenticated
  using (auth.uid() = sender_id or auth.uid() = recipient_id);

drop policy if exists "Authenticated users can send direct messages as self" on public.dm_messages;
create policy "Authenticated users can send direct messages as self"
  on public.dm_messages
  for insert
  to authenticated
  with check (auth.uid() = sender_id);

drop policy if exists "Senders can delete own direct messages" on public.dm_messages;
create policy "Senders can delete own direct messages"
  on public.dm_messages
  for delete
  to authenticated
  using (auth.uid() = sender_id);

-- 5. Enable Supabase Realtime for live chat & direct messages
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'dm_messages'
  ) then
    alter publication supabase_realtime add table public.dm_messages;
  end if;
end $$;
