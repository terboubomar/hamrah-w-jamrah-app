-- Branch modes, operating limits and the history of each order.
-- Lovable owns the migrations, so this file is the source text to apply through Lovable, after schema.sql.
-- It only adds: every old row stays valid, and the code works before and after it.

alter table public.store_settings
  add column branch_load text not null default 'normal' check (branch_load in ('normal', 'busy', 'very_busy')),
  -- A timed pause. Orders are taken again once this time has passed, without any job.
  add column paused_until timestamptz,
  add column pause_reason text check (char_length(pause_reason) <= 100),
  -- Who decided the state above, and when. The time also stops two devices overwriting each other.
  add column branch_by text check (char_length(branch_by) <= 120),
  add column branch_at timestamptz,
  -- Time limits, busy minutes and working hours. {} means the defaults in src/lib/operations.ts.
  add column operations jsonb not null default '{}'::jsonb check (jsonb_typeof(operations) = 'object');

-- What each employee did to an order. Written by the server only, never changed afterwards.
create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  event text not null check (event in ('accepted', 'ready', 'collected', 'rejected', 'refunded', 'refund_failed')),
  -- The employee's name as it was then.
  actor text check (char_length(actor) <= 120),
  created_at timestamptz not null default now()
);
create index order_events_order_idx on public.order_events (order_id, created_at);

alter table public.order_events enable row level security;
revoke all on public.order_events from anon, authenticated, service_role;
grant select on public.order_events to authenticated;
grant select, insert on public.order_events to service_role;
create policy "staff read order events" on public.order_events for select to authenticated using ((select public.is_staff()));
