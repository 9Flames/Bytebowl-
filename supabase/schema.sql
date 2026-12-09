-- ByteBowl Official Website (Phase 9) — Supabase Database & Private Storage Migration
-- Reuses the existing ByteBowl Supabase project and its pre-existing public.admin_users table
-- (columns: user_id, email, role, is_active, created_at).
-- This migration intentionally does NOT create, alter, or modify RLS policies on public.admin_users.

create extension if not exists pgcrypto;

-- 1. APK Releases Registry
create table if not exists public.apk_releases (
  id uuid primary key default gen_random_uuid(),
  version text not null,
  title text not null,
  storage_path text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0),
  sha256 text not null,
  min_android_version text not null default 'Android 8.0 (API 26)',
  release_notes text not null default '',
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'published', 'archived')),
  scheduled_for timestamptz,
  published_at timestamptz,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_apk_releases_status on public.apk_releases (status);
create index if not exists idx_apk_releases_published_at on public.apk_releases (published_at desc);

-- 2. Website Launch & Release Settings (Singleton row id = 1)
-- Launch time: 15 December 2026, 12:00 PM Nigerian time (WAT) = 2026-12-15 11:00:00+00
create table if not exists public.website_settings (
  id integer primary key default 1 check (id = 1),
  launch_timestamp timestamptz not null default '2026-12-15 11:00:00+00',
  published_release_id uuid references public.apk_releases(id) on delete set null,
  downloads_enabled boolean not null default true,
  release_announcement text not null default '',
  updated_by text,
  updated_at timestamptz not null default now()
);

insert into public.website_settings (id, launch_timestamp, downloads_enabled, release_announcement)
values (1, '2026-12-15 11:00:00+00', true, '')
on conflict (id) do nothing;

-- 3. Enable Row Level Security (RLS) on website resources only
alter table public.apk_releases enable row level security;
alter table public.website_settings enable row level security;

-- Lock down direct public access to website tables.
-- Public reads and gated APK downloads are mediated by the Express backend
-- using the server-side SUPABASE_SERVICE_ROLE_KEY so unpublished APKs and pre-launch files
-- are never exposed directly to clients.
revoke all on public.apk_releases from anon, authenticated;
revoke all on public.website_settings from anon, authenticated;

-- 4. Private Supabase Storage Bucket for APK Binaries
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'apk-releases',
  'apk-releases',
  false,
  157286400, -- 150 MB
  array['application/vnd.android.package-archive', 'application/octet-stream', 'application/zip']
)
on conflict (id) do nothing;
