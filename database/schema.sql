-- Orders database for Hamrah w Jamrah.
-- Lovable owns drizzle/ and supabase/migrations/, so this file is the source text to apply through Lovable.
-- Customers never touch these tables: the app talks to /api/public/*, and the server uses the service role.
-- Money is stored in halalas (integers).

create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.store_settings (
  id boolean primary key default true check (id),
  is_open boolean not null default false,
  delivery_enabled boolean not null default false,
  delivery_fee integer not null default 0 check (delivery_fee >= 0)
);
insert into public.store_settings default values;

create table public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort integer not null default 0,
  is_active boolean not null default true
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.menu_categories (id),
  name text not null,
  description text,
  price integer not null check (price >= 0),
  image_url text,
  -- [{ "id": "bread", "name": "...", "min": 1, "max": 1, "choices": [{ "id": "...", "name": "...", "price": 0 }] }]
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  sort integer not null default 0,
  is_active boolean not null default true
);
create index menu_items_category_idx on public.menu_items (category_id);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no bigint generated always as identity (start with 1001),
  -- Secret the customer's phone holds to follow this order.
  access_token uuid not null unique default gen_random_uuid(),
  -- Made by the phone, so a double tap cannot create two orders.
  request_id uuid not null unique,
  customer_name text not null check (char_length(customer_name) between 1 and 60),
  customer_phone text not null check (customer_phone ~ '^05[0-9]{8}$'),
  fulfilment text not null check (fulfilment in ('pickup', 'delivery')),
  delivery_address text,
  note text check (char_length(note) <= 300),
  -- Names and prices as they were when ordered.
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  subtotal integer not null check (subtotal > 0),
  delivery_fee integer not null default 0 check (delivery_fee >= 0),
  total integer not null check (total = subtotal + delivery_fee),
  status text not null default 'new' check (status in ('new', 'accepted', 'ready', 'collected', 'rejected')),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid', 'refunded', 'refund_failed')),
  invoice_id text unique,
  invoice_url text,
  payment_id text,
  ready_minutes integer check (ready_minutes between 1 and 180),
  reject_reason text check (char_length(reject_reason) <= 200),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  accepted_at timestamptz,
  ready_at timestamptz,
  closed_at timestamptz,
  check (fulfilment = 'pickup' or char_length(delivery_address) between 5 and 300),
  -- The branch only ever works on orders that were paid.
  check (status = 'new' or payment_status <> 'pending')
);
create index orders_open_idx on public.orders (paid_at) where status in ('new', 'accepted', 'ready');
create index orders_phone_idx on public.orders (customer_phone, created_at);

-- True when the signed-in user is branch staff.
create function public.is_staff() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.staff where user_id = (select auth.uid())) $$;
revoke execute on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

alter table public.staff enable row level security;
alter table public.store_settings enable row level security;
alter table public.menu_categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.orders enable row level security;

revoke all on public.staff, public.store_settings, public.menu_categories, public.menu_items, public.orders
  from anon, authenticated;
grant select on public.orders, public.store_settings to authenticated;
grant all on public.staff, public.store_settings, public.menu_categories, public.menu_items, public.orders
  to service_role;

-- Staff can read; every write goes through the server, which checks the allowed steps.
create policy "staff read orders" on public.orders for select to authenticated using ((select public.is_staff()));
create policy "staff read settings" on public.store_settings for select to authenticated using ((select public.is_staff()));

-- Live updates on the cashier screen.
alter publication supabase_realtime add table public.orders;

-- Sign-in codes sent by SMS. Only the server reads or writes them, and codes are stored hashed.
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
