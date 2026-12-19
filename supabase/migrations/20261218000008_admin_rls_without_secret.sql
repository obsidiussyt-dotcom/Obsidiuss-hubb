-- Obsidiuss Hub — Admin Write RLS Policies (No SUPABASE_SECRET_KEY Needed)
-- Safe additive migration: leaves public.inquiries and all existing data untouched.
-- Run this in a BLANK Supabase SQL Editor tab (Ctrl+A -> Delete first):
-- https://supabase.com/dashboard/project/zxgpwbprvkyvgfvdiqmk/sql/new

-- Ensure public storage bucket exists
insert into storage.buckets (id, name, public)
values ('obsidiuss-files', 'obsidiuss-files', true)
on conflict (id) do nothing;

-- 1. hub_public_state: admin (obsidiussyt@gmail.com) can insert/update/delete
alter table public.hub_public_state enable row level security;

drop policy if exists "Admin write hub_public_state insert" on public.hub_public_state;
create policy "Admin write hub_public_state insert"
  on public.hub_public_state
  for insert
  to authenticated
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');

drop policy if exists "Admin write hub_public_state update" on public.hub_public_state;
create policy "Admin write hub_public_state update"
  on public.hub_public_state
  for update
  to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');

drop policy if exists "Admin write hub_public_state delete" on public.hub_public_state;
create policy "Admin write hub_public_state delete"
  on public.hub_public_state
  for delete
  to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');

-- 2. hub_private_state: strictly admin only (select/insert/update/delete)
alter table public.hub_private_state enable row level security;

drop policy if exists "Admin read hub_private_state" on public.hub_private_state;
create policy "Admin read hub_private_state"
  on public.hub_private_state
  for select
  to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');

drop policy if exists "Admin write hub_private_state insert" on public.hub_private_state;
create policy "Admin write hub_private_state insert"
  on public.hub_private_state
  for insert
  to authenticated
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');

drop policy if exists "Admin write hub_private_state update" on public.hub_private_state;
create policy "Admin write hub_private_state update"
  on public.hub_private_state
  for update
  to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');

drop policy if exists "Admin write hub_private_state delete" on public.hub_private_state;
create policy "Admin write hub_private_state delete"
  on public.hub_private_state
  for delete
  to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');

-- 3. hub_files: admin full write/delete; authenticated users can register Public Uploads (resources/images)
alter table public.hub_files enable row level security;

drop policy if exists "Authenticated insert hub_files" on public.hub_files;
create policy "Authenticated insert hub_files"
  on public.hub_files
  for insert
  to authenticated
  with check (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
    or folder in ('resources', 'images')
  );

drop policy if exists "Admin update hub_files" on public.hub_files;
create policy "Admin update hub_files"
  on public.hub_files
  for update
  to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');

drop policy if exists "Admin delete hub_files" on public.hub_files;
create policy "Admin delete hub_files"
  on public.hub_files
  for delete
  to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');

-- 4. storage.objects (bucket: obsidiuss-files):
--    - Admin (obsidiussyt@gmail.com) can upload/overwrite/delete anywhere in obsidiuss-files.
--    - Authenticated members can upload into resources/ and images/ for Public Uploads & avatars.
drop policy if exists "Public read access for obsidiuss-files" on storage.objects;
create policy "Public read access for obsidiuss-files"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'obsidiuss-files');

drop policy if exists "Authenticated upload to obsidiuss-files" on storage.objects;
create policy "Authenticated upload to obsidiuss-files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'obsidiuss-files'
    and (
      lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
      or (storage.foldername(name))[1] in ('resources', 'images')
    )
  );

drop policy if exists "Admin update obsidiuss-files" on storage.objects;
create policy "Admin update obsidiuss-files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'obsidiuss-files'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  )
  with check (
    bucket_id = 'obsidiuss-files'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

drop policy if exists "Admin delete obsidiuss-files" on storage.objects;
create policy "Admin delete obsidiuss-files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'obsidiuss-files'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );
