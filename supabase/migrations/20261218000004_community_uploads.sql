-- Obsidiuss Hub — Public Uploads, Likes, and Saved Uploads Schema
-- Leaves public.inquiries completely untouched.
-- Paste into a blank Supabase SQL Editor tab:
-- https://supabase.com/dashboard/project/zxgpwbprvkyvgfvdiqmk/sql/new

create table if not exists public.public_uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  description text not null check (char_length(trim(description)) between 1 and 5000),
  category text not null default 'pc-software' check (
    category in ('minecraft', 'android', 'pc-software', 'source-code', 'dev-tools', 'tutorials', 'files', 'other')
  ),
  version text not null default '1.0.0' check (char_length(trim(version)) between 1 and 40),
  download_url text not null check (char_length(trim(download_url)) between 1 and 2048),
  thumbnail_url text not null default '',
  file_size text not null default '',
  sha256 text not null default '',
  tags text[] not null default '{}',
  owner_name text not null default 'Member',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_public_uploads_created_at on public.public_uploads (created_at desc);
create index if not exists idx_public_uploads_user_id on public.public_uploads (user_id);
create index if not exists idx_public_uploads_category on public.public_uploads (category);

alter table public.public_uploads enable row level security;

drop policy if exists "Anyone can view public uploads" on public.public_uploads;
create policy "Anyone can view public uploads"
  on public.public_uploads
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Authenticated users can publish uploads" on public.public_uploads;
create policy "Authenticated users can publish uploads"
  on public.public_uploads
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Owners or admin can update uploads" on public.public_uploads;
create policy "Owners or admin can update uploads"
  on public.public_uploads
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

drop policy if exists "Owners or admin can delete uploads" on public.public_uploads;
create policy "Owners or admin can delete uploads"
  on public.public_uploads
  for delete
  to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

create table if not exists public.upload_likes (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.public_uploads (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (upload_id, user_id)
);

create index if not exists idx_upload_likes_upload_id on public.upload_likes (upload_id);
create index if not exists idx_upload_likes_user_id on public.upload_likes (user_id);

alter table public.upload_likes enable row level security;

drop policy if exists "Anyone can view upload likes" on public.upload_likes;
create policy "Anyone can view upload likes"
  on public.upload_likes
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Authenticated users can like uploads" on public.upload_likes;
create policy "Authenticated users can like uploads"
  on public.upload_likes
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can unlike their own likes" on public.upload_likes;
create policy "Users can unlike their own likes"
  on public.upload_likes
  for delete
  to authenticated
  using (auth.uid() = user_id);

create table if not exists public.saved_uploads (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.public_uploads (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (upload_id, user_id)
);

create index if not exists idx_saved_uploads_upload_id on public.saved_uploads (upload_id);
create index if not exists idx_saved_uploads_user_id on public.saved_uploads (user_id);

alter table public.saved_uploads enable row level security;

drop policy if exists "Users can view their own saved uploads" on public.saved_uploads;
create policy "Users can view their own saved uploads"
  on public.saved_uploads
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Authenticated users can save uploads" on public.saved_uploads;
create policy "Authenticated users can save uploads"
  on public.saved_uploads
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can remove their own saved uploads" on public.saved_uploads;
create policy "Users can remove their own saved uploads"
  on public.saved_uploads
  for delete
  to authenticated
  using (auth.uid() = user_id);
