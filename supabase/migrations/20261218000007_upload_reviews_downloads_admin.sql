-- Obsidiuss Hub — Public Upload Comments, Star Ratings, Download Tracking & Admin Badges
-- Safe additive migration: leaves public.inquiries and all existing rows untouched.
-- Paste into a blank Supabase SQL Editor tab:
-- https://supabase.com/dashboard/project/zxgpwbprvkyvgfvdiqmk/sql/new

alter table public.public_uploads
  add column if not exists downloads_count integer not null default 0 check (downloads_count >= 0),
  add column if not exists status text not null default 'approved' check (status in ('pending', 'approved', 'rejected')),
  add column if not exists featured boolean not null default false,
  add column if not exists verified boolean not null default false;

create index if not exists idx_public_uploads_status on public.public_uploads (status);

-- Allow admin (obsidiussyt@gmail.com) to approve, reject, feature, or verify any upload
drop policy if exists "Admin can update any public upload" on public.public_uploads;
create policy "Admin can update any public upload"
  on public.public_uploads
  for update
  to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  )
  with check (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

-- Allow admin to manage member roles in profiles
drop policy if exists "Admin can update member roles" on public.profiles;
create policy "Admin can update member roles"
  on public.profiles
  for update
  to authenticated
  using (
    auth.uid() = id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  )
  with check (
    auth.uid() = id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

-- Public Upload Comments
create table if not exists public.upload_comments (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.public_uploads (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_name text not null default 'Member' check (char_length(trim(author_name)) between 1 and 60),
  author_avatar text not null default '',
  content text not null check (char_length(trim(content)) between 1 and 1500),
  created_at timestamptz not null default now()
);

create index if not exists idx_upload_comments_upload_id on public.upload_comments (upload_id);

alter table public.upload_comments enable row level security;

drop policy if exists "Anyone can read upload comments" on public.upload_comments;
create policy "Anyone can read upload comments"
  on public.upload_comments
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Authenticated users can post upload comments" on public.upload_comments;
create policy "Authenticated users can post upload comments"
  on public.upload_comments
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Authors and admins can delete upload comments" on public.upload_comments;
create policy "Authors and admins can delete upload comments"
  on public.upload_comments
  for delete
  to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

-- Public Upload Star Ratings (1 to 5)
create table if not exists public.upload_ratings (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.public_uploads (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  stars integer not null check (stars >= 1 and stars <= 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (upload_id, user_id)
);

create index if not exists idx_upload_ratings_upload_id on public.upload_ratings (upload_id);

alter table public.upload_ratings enable row level security;

drop policy if exists "Anyone can read upload ratings" on public.upload_ratings;
create policy "Anyone can read upload ratings"
  on public.upload_ratings
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Authenticated users can rate uploads" on public.upload_ratings;
create policy "Authenticated users can rate uploads"
  on public.upload_ratings
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own upload rating" on public.upload_ratings;
create policy "Users can update own upload rating"
  on public.upload_ratings
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own upload rating" on public.upload_ratings;
create policy "Users can delete own upload rating"
  on public.upload_ratings
  for delete
  to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

-- Atomic download counter RPC (safe for public visitors without opening table updates)
create or replace function public.increment_upload_downloads(target_upload_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  new_count integer;
begin
  update public.public_uploads
  set downloads_count = coalesce(downloads_count, 0) + 1
  where id = target_upload_id
  returning downloads_count into new_count;

  return coalesce(new_count, 0);
end;
$$;

grant execute on function public.increment_upload_downloads(uuid) to anon, authenticated;
