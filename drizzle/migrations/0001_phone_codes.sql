create table public.phone_codes (
  id uuid primary key default gen_random_uuid(),
  phone text not null check (phone ~ '^05[0-9]{8}$'),
  code_hash text not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index phone_codes_phone_idx on public.phone_codes (phone, created_at);
create index phone_codes_created_idx on public.phone_codes (created_at);
alter table public.phone_codes enable row level security;
revoke all on public.phone_codes from anon, authenticated;
grant all on public.phone_codes to service_role;