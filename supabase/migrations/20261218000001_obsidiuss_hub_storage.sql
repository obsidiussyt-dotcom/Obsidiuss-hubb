-- Obsidiuss Hub — Supabase Postgres & Storage Sync Schema (zxgpwbprvkyvgfvdiqmk)
-- Run this in Supabase Dashboard -> SQL Editor:
-- https://supabase.com/dashboard/project/zxgpwbprvkyvgfvdiqmk/sql/new

-- 1. Public Hub State (resources, projects, announcements, discussions, comments, categories, reels, ratings, certificates, siteVisits)
-- Private feedback & moderation reports are NEVER stored in this table.
create table if not exists public.hub_public_state (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.hub_public_state enable row level security;

drop policy if exists "Allow public read of hub_public_state" on public.hub_public_state;
create policy "Allow public read of hub_public_state"
  on public.hub_public_state
  for select
  to anon, authenticated
  using (true);

-- 2. Private Admin State (feedback inbox & moderation reports — accessible only via server SUPABASE_SECRET_KEY)
create table if not exists public.hub_private_state (
  id text primary key,
  feedback jsonb not null default '[]'::jsonb,
  reports jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.hub_private_state enable row level security;

-- 3. Uploaded File Metadata Registry
create table if not exists public.hub_files (
  id uuid primary key default gen_random_uuid(),
  folder text not null,
  file_name text not null,
  original_name text not null,
  storage_path text not null unique,
  public_url text not null,
  size_bytes bigint not null default 0,
  sha256 text,
  md5 text,
  mime_type text,
  created_at timestamptz not null default now()
);

create index if not exists idx_hub_files_created_at on public.hub_files (created_at desc);

alter table public.hub_files enable row level security;

drop policy if exists "Allow public read of hub_files" on public.hub_files;
create policy "Allow public read of hub_files"
  on public.hub_files
  for select
  to anon, authenticated
  using (true);

-- 4. Public Storage Bucket for Releases, Images, Reels & Vault Files
insert into storage.buckets (id, name, public)
values ('obsidiuss-files', 'obsidiuss-files', true)
on conflict (id) do nothing;

drop policy if exists "Public read access for obsidiuss-files" on storage.objects;
create policy "Public read access for obsidiuss-files"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'obsidiuss-files');
