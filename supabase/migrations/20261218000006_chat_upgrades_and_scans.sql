-- Obsidiuss Hub — Chat Upgrades (Reactions, Pinned Messages) & Public Upload Auto-Scan Columns
-- Safe to run on top of existing tables; leaves public.inquiries and existing rows untouched.
-- Paste into a blank Supabase SQL Editor tab:
-- https://supabase.com/dashboard/project/zxgpwbprvkyvgfvdiqmk/sql/new

alter table public.chat_groups
  add column if not exists pinned_message_id uuid references public.chat_messages (id) on delete set null;

create table if not exists public.chat_message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  emoji text not null check (char_length(trim(emoji)) between 1 and 16),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

create index if not exists idx_chat_reactions_message_id on public.chat_message_reactions (message_id);

alter table public.chat_message_reactions enable row level security;

drop policy if exists "View reactions in accessible rooms" on public.chat_message_reactions;
create policy "View reactions in accessible rooms"
  on public.chat_message_reactions
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.chat_messages m
      join public.chat_groups g on g.id = m.group_id
      where m.id = message_id
        and (
          (g.kind = 'group' and g.visibility = 'public')
          or public.is_group_member(g.id)
          or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
        )
    )
  );

drop policy if exists "Authenticated users can add reactions" on public.chat_message_reactions;
create policy "Authenticated users can add reactions"
  on public.chat_message_reactions
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can remove own reactions" on public.chat_message_reactions;
create policy "Users can remove own reactions"
  on public.chat_message_reactions
  for delete
  to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com'
  );

alter table public.public_uploads
  add column if not exists scan_verdict text check (
    scan_verdict is null or scan_verdict in ('CLEAN', 'LOW_RISK', 'SUSPICIOUS', 'MALICIOUS')
  ),
  add column if not exists scan_risk_score integer check (
    scan_risk_score is null or (scan_risk_score >= 0 and scan_risk_score <= 100)
  );
