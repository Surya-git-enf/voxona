create table prompts (id text primary key, language text not null, category text not null, text text not null);
create table clips (id uuid primary key default gen_random_uuid(), prompt_id text references prompts, model text not null, url text not null, unique(prompt_id, model));
create table comparisons (
  id uuid primary key default gen_random_uuid(), tester_id uuid not null, prompt_id text references prompts,
  left_model text not null, right_model text not null,
  preferred text, ratings jsonb, tags jsonb, note text,
  created_at timestamptz default now(), submitted_at timestamptz);
alter table prompts enable row level security;
alter table clips enable row level security;
alter table comparisons enable row level security;
insert into storage.buckets (id, name, public) values ('audio','audio',true);
grant select, insert, update, delete on prompts, clips, comparisons to service_role;
