-- Run once in Supabase SQL Editor, after schema.sql and 002_voices.sql.
-- Safe additive migration: preserves existing prompts, clips, and comparisons.

-- Support custom user-generated prompts and store audio URLs for gated download & dashboard playback
alter table comparisons alter column prompt_id drop not null;
alter table comparisons add column if not exists custom_text text;
alter table comparisons add column if not exists language text;
alter table comparisons add column if not exists category text;
alter table comparisons add column if not exists left_url text;
alter table comparisons add column if not exists right_url text;

-- Optional tester profile and consent timestamp
create table if not exists tester_profiles (
  tester_id uuid primary key,
  display_name text,
  experience_level text,
  consent_accepted_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Tracks live user-generated blind A/B requests for daily cap enforcement
create table if not exists custom_jobs (
  id uuid primary key default gen_random_uuid(),
  tester_id uuid not null,
  comparison_id uuid references comparisons(id) on delete set null,
  language text not null,
  voice text not null,
  char_count int not null,
  created_at timestamptz default now()
);
create index if not exists idx_custom_jobs_tester_created on custom_jobs (tester_id, created_at desc);
create index if not exists idx_custom_jobs_created on custom_jobs (created_at desc);

-- Credit wallet ledger (50% value flywheel: earned per completed blind evaluation)
create table if not exists credit_ledger (
  id uuid primary key default gen_random_uuid(),
  tester_id uuid not null,
  delta int not null,
  reason text not null,
  comparison_id uuid unique references comparisons(id) on delete set null,
  created_at timestamptz default now()
);
create index if not exists idx_credit_ledger_tester on credit_ledger (tester_id, created_at desc);

alter table tester_profiles enable row level security;
alter table custom_jobs enable row level security;
alter table credit_ledger enable row level security;

grant select, insert, update, delete on tester_profiles, custom_jobs, credit_ledger to service_role;

-- Helpful indexes for /api/next and /api/dashboard
create index if not exists idx_comparisons_tester_voice_submitted on comparisons (tester_id, voice, submitted_at);
create index if not exists idx_comparisons_submitted on comparisons (submitted_at desc);
