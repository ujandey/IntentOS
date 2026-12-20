-- Intentos storage. Safe to run more than once.
-- Only the Worker reads and writes, using the secret (service role) key, which bypasses RLS.
-- RLS is on with no policies, so the anon and authenticated roles can do nothing.

create extension if not exists pgcrypto;

create table if not exists public.runs (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  name           text not null check (char_length(name) between 1 and 40),
  language       text not null check (language in ('en', 'hi', 'hinglish')),
  xqc_total      int  not null default 0 check (xqc_total >= 0),
  tokens_raw     int  not null default 0 check (tokens_raw >= 0),
  tokens_refined int  not null default 0 check (tokens_refined >= 0),
  engine_tokens  int  not null default 0 check (engine_tokens >= 0)
);

create index if not exists runs_name_idx on public.runs (name);

alter table public.runs enable row level security;
revoke all on table public.runs from anon, authenticated;
grant select, insert on table public.runs to service_role;

-- Optional. The Worker aggregates in code from `runs`; this view gives the same numbers in the SQL editor.
-- Names are grouped case-insensitively and tokens_saved can be negative when prompts grew, as in the Worker.
create or replace view public.leaderboard
with (security_invoker = true) as
select
  min(trim(name))                                   as name,
  count(*)::int                                     as runs,
  coalesce(sum(xqc_total), 0)::int                  as xqc_total,
  coalesce(sum(tokens_raw - tokens_refined), 0)::int as tokens_saved
from public.runs
group by lower(trim(name))
order by xqc_total desc, tokens_saved desc, runs desc;

revoke all on table public.leaderboard from anon, authenticated;

