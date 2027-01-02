-- Reports, payment reconciliation, daily closing and sales targets.
-- Lovable owns the migrations, so this file is the source text to apply through Lovable, after operations.sql.
-- It only adds: no column is removed or renamed and no amount, status or time of an order is changed.
-- Only the server (service_role) can read or run anything here. Staff reach it through src/lib/reports.functions.ts,
-- which checks that they are an admin.

-- Money rules, in one place. Everything is in halalas.
--   money_at     when the money was taken: an electronic payment when the server confirmed it (paid_at),
--                payment at pickup when the customer collected the order (closed_at). Null while nothing was paid.
--   reversed_at  when a paid electronic order was rejected. The sale is taken back on that day, not on the day it was paid.
--   sale         paid and not rejected.
--   test         paid with Moyasar's test key. Left out of every report once the live key is in use.

alter table public.orders add column test boolean;
comment on column public.orders.test is 'Paid electronically with the payment gateway''s test key. Null: no electronic payment.';
-- Until this change the gateway only ever had its test key.
update public.orders set test = true
  where payment_status <> 'pending' and payment_id is not null and payment_id <> 'at_pickup';

create view public.order_facts with (security_invoker = true) as
select
  o.id, o.order_no, o.customer_name, o.customer_phone, o.items, o.subtotal, o.delivery_fee, o.total,
  o.status, o.payment_status, o.payment_id, o.invoice_id, o.reject_reason,
  o.created_at, o.accepted_at, o.ready_at, o.closed_at,
  case when o.fulfilment = 'delivery' then 'delivery'
       when o.note like 'استلام من السيارة: %' then 'car' else 'pickup' end as kind,
  case when o.payment_id = 'at_pickup' then 'pickup' else 'electronic' end as method,
  coalesce(o.test, false) as test,
  -- When the order reached the branch: paid electronically, or sent by the call center.
  case when o.payment_status <> 'pending' then o.paid_at end as arrived_at,
  case when o.payment_status = 'pending' then null
       when o.payment_id = 'at_pickup' then case when o.status = 'collected' then o.closed_at end
       else o.paid_at end as money_at,
  case when o.payment_status <> 'pending' and o.payment_id is distinct from 'at_pickup' and o.status = 'rejected'
       then o.closed_at end as reversed_at,
  (o.payment_status <> 'pending' and o.status <> 'rejected'
    and (o.payment_id is distinct from 'at_pickup' or o.status = 'collected')) as sale,
  case when o.payment_status = 'pending' then null
       when o.status = 'collected' then 'completed'
       when o.status <> 'rejected' then 'open'
       when o.reject_reason = 'ألغاه العميل' then 'cancelled'
       when o.reject_reason = 'لم يحضر العميل' then 'no_show'
       else 'rejected' end as outcome,
  -- Nothing was paid on a rejected order to be paid at pickup, so it has no refund.
  case when o.status <> 'rejected' or o.payment_id = 'at_pickup' or o.payment_status = 'pending' then null
       when o.payment_status = 'refunded' then 'completed'
       when o.payment_status = 'refund_failed' then 'failed' else 'pending' end as refund_state,
  -- Seconds of each stage. Null when a time is missing, in the wrong order or longer than six hours.
  case when o.accepted_at - o.paid_at between interval '0' and interval '6 hours'
       then extract(epoch from o.accepted_at - o.paid_at)::int end as accept_s,
  case when o.ready_at - o.accepted_at between interval '0' and interval '6 hours'
       then extract(epoch from o.ready_at - o.accepted_at)::int end as prepare_s,
  case when o.status = 'collected' and o.closed_at - o.ready_at between interval '0' and interval '6 hours'
       then extract(epoch from o.closed_at - o.ready_at)::int end as leave_s,
  case when o.status = 'collected' and o.closed_at - o.paid_at between interval '0' and interval '6 hours'
       then extract(epoch from o.closed_at - o.paid_at)::int end as life_s
from public.orders o;

-- The same expressions as money_at, reversed_at and arrived_at above, so the reports read only their period.
create index orders_money_idx on public.orders ((
  case when payment_status = 'pending' then null
       when payment_id = 'at_pickup' then case when status = 'collected' then closed_at end
       else paid_at end));
create index orders_arrived_idx on public.orders ((case when payment_status <> 'pending' then paid_at end));
create index orders_payment_idx on public.orders (payment_id) where payment_id is not null;
create index orders_rejected_idx on public.orders (closed_at) where status = 'rejected';

-- What Moyasar says. Filled by reading its API, never by typing.
create table public.provider_payments (
  id text primary key check (char_length(id) <= 100),
  status text not null,
  amount integer not null,
  currency text not null,
  -- Moyasar calls this an estimate. The final fee is in the settlement line.
  fee integer,
  refunded integer not null default 0,
  refunded_at timestamptz,
  invoice_id text,
  -- The order number we sent in the metadata.
  order_ref text,
  method text,
  test boolean not null,
  created_at timestamptz not null,
  synced_at timestamptz not null default now()
);
create index provider_payments_time_idx on public.provider_payments (created_at);

create table public.provider_settlements (
  id text primary key check (char_length(id) <= 100),
  amount integer not null,
  fee integer not null,
  currency text not null,
  lines integer not null,
  test boolean not null,
  created_at timestamptz not null,
  synced_at timestamptz not null default now()
);
create table public.provider_settlement_lines (
  settlement_id text not null references public.provider_settlements (id) on delete cascade,
  line integer not null,
  payment_id text,
  type text not null,
  payment_amount integer,
  amount integer not null,
  fee integer not null,
  primary key (settlement_id, line)
);
create index provider_lines_payment_idx on public.provider_settlement_lines (payment_id);

-- One reading of Moyasar. A payment counts as "not found" only inside a period that was read to its end.
create table public.provider_syncs (
  id bigint generated always as identity primary key,
  from_at timestamptz not null,
  to_at timestamptz not null,
  test boolean not null,
  stage text not null default 'payments' check (stage in ('payments', 'settlements', 'done')),
  page integer not null default 1,
  -- Null until asked. False: this Moyasar account or key cannot read settlements.
  settlements_ok boolean,
  actor text check (char_length(actor) <= 120),
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- A difference someone has to look at. Its amounts are what was found; they are never changed afterwards.
create table public.finance_cases (
  id bigint generated always as identity primary key,
  kind text not null,
  reference text not null,
  order_id uuid references public.orders (id) on delete set null,
  expected integer,
  actual integer,
  test boolean not null,
  status text not null default 'new' check (status in ('new', 'reviewing', 'verified', 'resolved', 'needs_data')),
  detected_at timestamptz not null default now(),
  unique (kind, reference)
);
create table public.finance_case_events (
  id bigint generated always as identity primary key,
  case_id bigint not null references public.finance_cases (id) on delete cascade,
  status text not null,
  note text check (char_length(note) <= 500),
  actor text not null check (char_length(actor) <= 120),
  created_at timestamptz not null default now()
);
create index finance_case_events_idx on public.finance_case_events (case_id, id);

-- Every closing and reopening of a business day is a new row. The last one is the day's state.
create table public.daily_closings (
  id bigint generated always as identity primary key,
  business_date date not null,
  kind text not null check (kind in ('closed', 'reopened')),
  -- The figures as they were at that moment.
  snapshot jsonb,
  declared integer check (declared between 0 and 100000000),
  note text check (char_length(note) <= 500),
  actor text not null check (char_length(actor) <= 120),
  created_at timestamptz not null default now()
);
create index daily_closings_idx on public.daily_closings (business_date, id);

-- A new target is a new row from a date on, so an old period keeps the target it had. A null value ends it.
create table public.sales_targets (
  id bigint generated always as identity primary key,
  metric text not null check (metric in ('sales', 'orders', 'average', 'rejection', 'prepare')),
  period text not null check (period in ('day', 'week', 'month')),
  -- Halalas, orders, hundredths of a percent or seconds.
  value integer check (value > 0),
  valid_from date not null,
  actor text not null check (char_length(actor) <= 120),
  created_at timestamptz not null default now()
);

-- Who took figures out of the panel.
create table public.report_exports (
  id bigint generated always as identity primary key,
  report text not null,
  format text not null,
  period text not null,
  row_count integer not null,
  actor text not null check (char_length(actor) <= 120),
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['provider_payments', 'provider_settlements', 'provider_settlement_lines', 'provider_syncs',
    'finance_cases', 'finance_case_events', 'daily_closings', 'sales_targets', 'report_exports'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    -- No delete anywhere, and no update on what is a record of the past.
    execute format('grant select, insert on public.%I to service_role', t);
  end loop;
end $$;
grant update on public.provider_payments, public.provider_settlements, public.provider_syncs to service_role;
grant update (status) on public.finance_cases to service_role;
revoke all on public.order_facts from anon, authenticated, service_role;
grant select on public.order_facts to service_role;

-- The business day starts at 6:00 in Riyadh. This is the day's own clock: 0:00 is 6:00, 23:59 is 5:59.
create function public.report_clock(t timestamptz) returns timestamp
language sql immutable parallel safe set search_path = '' as
$$ select (t at time zone 'Asia/Riyadh') - interval '6 hours' $$;

-- When the money came back. The event is exact; the rejection time stands in for refunds older than the event list.
create function public.report_refunded_at(p_order uuid, p_closed timestamptz) returns timestamptz
language sql stable set search_path = '' as
$$ select coalesce((select min(e.created_at) from public.order_events e where e.order_id = p_order and e.event = 'refunded'), p_closed) $$;

create function public.report_summary(p_from timestamptz, p_to timestamptz, p_test boolean) returns jsonb
language sql stable set search_path = '' as $$
with paid as (
  select id, kind, method, sale, subtotal, delivery_fee, total, customer_phone from public.order_facts
  where money_at >= p_from and money_at < p_to and (p_test or not test)
), reversed as (
  select total from public.order_facts
  where status = 'rejected' and closed_at >= p_from and closed_at < p_to
    and reversed_at is not null and (p_test or not test)
), arrived as (
  select outcome, prepare_s, accepted_at, ready_at, total from public.order_facts
  where arrived_at >= p_from and arrived_at < p_to and (p_test or not test)
), people as (
  select distinct customer_phone from paid where sale
)
select jsonb_build_object(
  'gross', (select coalesce(sum(total), 0) from paid),
  'gross_orders', (select count(*) from paid),
  'products', (select coalesce(sum(subtotal), 0) from paid),
  'delivery', (select coalesce(sum(delivery_fee), 0) from paid),
  'electronic', (select coalesce(sum(total), 0) from paid where method = 'electronic'),
  'electronic_orders', (select count(*) from paid where method = 'electronic'),
  'at_pickup', (select coalesce(sum(total), 0) from paid where method = 'pickup'),
  'at_pickup_orders', (select count(*) from paid where method = 'pickup'),
  'reversed', (select coalesce(sum(total), 0) from reversed),
  'reversed_orders', (select count(*) from reversed),
  'orders', (select count(*) from paid where sale),
  'orders_total', (select coalesce(sum(total), 0) from paid where sale),
  'kinds', (select coalesce(jsonb_object_agg(kind, jsonb_build_object('orders', n, 'total', t)), '{}')
            from (select kind, count(*) n, sum(total) t from paid where sale group by kind) k),
  'arrived', (select count(*) from arrived),
  'completed', (select count(*) from arrived where outcome = 'completed'),
  'open', (select count(*) from arrived where outcome = 'open'),
  'rejected', (select count(*) from arrived where outcome = 'rejected'),
  'cancelled', (select count(*) from arrived where outcome = 'cancelled'),
  'no_show', (select count(*) from arrived where outcome = 'no_show'),
  'prepare_sum', (select coalesce(sum(prepare_s), 0) from arrived),
  'prepare_orders', (select count(prepare_s) from arrived),
  'prepare_invalid', (select count(*) from arrived where accepted_at is not null and ready_at is not null and prepare_s is null),
  'customers', (select count(*) from people),
  'returning', (select count(*) from people p where exists (
      select 1 from public.orders o where o.customer_phone = p.customer_phone
        and o.payment_status <> 'pending' and o.status <> 'rejected' and (p_test or o.test is not true)
        and (case when o.payment_id = 'at_pickup' then case when o.status = 'collected' then o.closed_at end else o.paid_at end) < p_from)),
  'since', (select min(created_at) from public.orders where payment_status <> 'pending' and (p_test or test is not true))
) $$;

-- Sales over time. With p_item only that product's lines. Every step of the period has a row, also without sales.
create function public.report_series(p_from timestamptz, p_to timestamptz, p_test boolean, p_step text, p_item text default null)
returns jsonb language sql stable set search_path = '' as $$
with step as (
  select case p_step when 'hour' then interval '1 hour' when 'week' then interval '7 days'
                     when 'month' then interval '1 month' else interval '1 day' end as size,
         -- The week starts on Sunday.
         case when p_step = 'week' then interval '1 day' else interval '0' end as shift,
         case when p_step in ('hour', 'week', 'month') then p_step else 'day' end as unit
), buckets as (
  select generate_series(
    date_trunc(unit, public.report_clock(p_from) + shift) - shift,
    public.report_clock(p_to) - interval '1 microsecond', size) as at
  from step where p_to > p_from
), taken as (
  select date_trunc(unit, public.report_clock(f.money_at) + shift) - shift as at, f.sale,
    case when p_item is null then f.total else
      (select sum((l ->> 'total')::int) from jsonb_array_elements(f.items) l where l ->> 'item_id' = p_item) end as total
  from public.order_facts f, step
  where f.money_at >= p_from and f.money_at < p_to and (p_test or not f.test)
    and (p_item is null or f.items @> jsonb_build_array(jsonb_build_object('item_id', p_item)))
), back as (
  select date_trunc(unit, public.report_clock(f.closed_at) + shift) - shift as at, sum(f.total) as total
  from public.order_facts f, step
  where f.status = 'rejected' and f.closed_at >= p_from and f.closed_at < p_to and f.reversed_at is not null
    and (p_test or not f.test) and p_item is null
  group by 1
), sums as (
  select at, sum(total) as gross, count(*) filter (where sale) as orders,
    coalesce(sum(total) filter (where sale), 0) as orders_total
  from taken group by at
)
select coalesce(jsonb_agg(jsonb_build_object(
  'at', to_char(b.at, 'YYYY-MM-DD"T"HH24'), 'gross', coalesce(s.gross, 0), 'reversed', coalesce(r.total, 0),
  'orders', coalesce(s.orders, 0), 'orders_total', coalesce(s.orders_total, 0)) order by b.at), '[]')
from buckets b left join sums s on s.at = b.at left join back r on r.at = b.at $$;

-- Weekday (0 is Sunday) by hour of the business day (0 is 6:00).
create function public.report_hours(p_from timestamptz, p_to timestamptz, p_test boolean) returns jsonb
language sql stable set search_path = '' as $$
with cells as (
  select extract(dow from public.report_clock(money_at))::int as day, extract(hour from public.report_clock(money_at))::int as hour,
    count(*) as orders, sum(total) as total, 0 as prepare_sum, 0 as prepare_orders, 0 as finished, 0 as rejected
  from public.order_facts where money_at >= p_from and money_at < p_to and sale and (p_test or not test) group by 1, 2
  union all
  select extract(dow from public.report_clock(arrived_at))::int, extract(hour from public.report_clock(arrived_at))::int,
    0, 0, coalesce(sum(prepare_s), 0), count(prepare_s), count(*) filter (where outcome <> 'open'), count(*) filter (where outcome = 'rejected')
  from public.order_facts where arrived_at >= p_from and arrived_at < p_to and (p_test or not test) group by 1, 2
)
select coalesce(jsonb_agg(to_jsonb(c) order by day, hour), '[]') from (
  select day, hour, sum(orders) orders, sum(total) total, sum(prepare_sum) prepare_sum, sum(prepare_orders) prepare_orders,
    sum(finished) finished, sum(rejected) rejected from cells group by day, hour) c $$;

-- Times of each stage. p_limits: the target seconds to accept, prepare, collect and hand over.
create function public.report_operations(p_from timestamptz, p_to timestamptz, p_test boolean, p_limits integer[]) returns jsonb
language sql stable set search_path = '' as $$
with arrived as materialized (
  select id, kind, outcome, accept_s, prepare_s, leave_s, life_s, accepted_at, ready_at, closed_at, status,
    public.report_clock(arrived_at) as clock
  from public.order_facts where arrived_at >= p_from and arrived_at < p_to and (p_test or not test)
), grouped as (
  select d.dim, d.key, count(*) filter (where outcome <> 'open') as finished,
    count(*) filter (where outcome = 'rejected') as rejected,
    count(accept_s) as accept_orders, avg(accept_s)::int as accept_avg,
    count(prepare_s) as prepare_orders, avg(prepare_s)::int as prepare_avg,
    percentile_cont(0.9) within group (order by prepare_s)::int as prepare_p90
  from arrived a cross join lateral (values ('hour', extract(hour from clock)::text), ('weekday', extract(dow from clock)::text), ('kind', kind)) d(dim, key)
  group by d.dim, d.key
), stages as (
  select s.stage, s.seconds, s.both_times, s.over
  from arrived a cross join lateral (values
    ('accept', accept_s, accepted_at is not null, accept_s > p_limits[1]),
    ('prepare', prepare_s, accepted_at is not null and ready_at is not null, prepare_s > p_limits[2]),
    ('collect', case when kind <> 'delivery' then leave_s end, kind <> 'delivery' and status = 'collected' and ready_at is not null, leave_s > p_limits[3]),
    ('handover', case when kind = 'delivery' then leave_s end, kind = 'delivery' and status = 'collected' and ready_at is not null, leave_s > p_limits[4]),
    ('life', life_s, status = 'collected', null)) s(stage, seconds, both_times, over)
)
select jsonb_build_object(
  'arrived', (select count(*) from arrived),
  'stages', (select coalesce(jsonb_object_agg(stage, jsonb_build_object('orders', n, 'invalid', bad, 'average', a, 'median', m, 'p90', p, 'over', o)), '{}')
    from (select stage, count(seconds) n, count(*) filter (where both_times and seconds is null) bad, avg(seconds)::int a,
      percentile_cont(0.5) within group (order by seconds)::int m, percentile_cont(0.9) within group (order by seconds)::int p,
      count(*) filter (where over and seconds is not null) o from stages group by stage) x),
  'groups', (select coalesce(jsonb_agg(to_jsonb(g)), '[]') from grouped g),
  -- Whoever pressed the button. Orders from before the event list have nobody.
  'people', (select coalesce(jsonb_agg(to_jsonb(p) order by p.actor), '[]') from (
    select e.actor, count(accept_s) filter (where e.event = 'accepted') as accept_orders,
      avg(accept_s) filter (where e.event = 'accepted')::int as accept_avg,
      count(prepare_s) filter (where e.event = 'ready') as prepare_orders,
      avg(prepare_s) filter (where e.event = 'ready')::int as prepare_avg
    from arrived a join public.order_events e on e.order_id = a.id and e.event in ('accepted', 'ready')
    where e.actor is not null group by e.actor) p)
) $$;

create function public.report_rejections(p_from timestamptz, p_to timestamptz, p_test boolean) returns jsonb
language sql stable set search_path = '' as $$
select coalesce(jsonb_agg(to_jsonb(r) order by r.orders desc, r.reason), '[]') from (
  select coalesce(nullif(trim(reject_reason), ''), 'بدون سبب') as reason, outcome, count(*) as orders, sum(total) as total,
    coalesce(sum(total) filter (where method = 'electronic'), 0) as paid,
    coalesce(sum(total) filter (where refund_state = 'completed'), 0) as refunded,
    coalesce(sum(total) filter (where refund_state in ('pending', 'failed')), 0) as owed
  from public.order_facts
  where arrived_at >= p_from and arrived_at < p_to and status = 'rejected' and (p_test or not test)
  group by 1, 2) r $$;

-- Products of counted orders, by the menu's own id. Two products with one name stay two rows.
create function public.report_products(p_from timestamptz, p_to timestamptz, p_test boolean) returns jsonb
language sql stable set search_path = '' as $$
with sold as materialized (
  select id, items, subtotal, money_at from public.order_facts
  where money_at >= p_from and money_at < p_to and sale and (p_test or not test)
), lines as materialized (
  select s.id, s.money_at, coalesce(l ->> 'item_id', 'name:' || (l ->> 'name')) as item, l ->> 'name' as name,
    (l ->> 'quantity')::int as quantity, (l ->> 'total')::int as total, l -> 'choices' as choices
  from sold s, jsonb_array_elements(s.items) l
), products as (
  select item, (array_agg(name order by money_at desc))[1] as name, count(distinct name) as names,
    sum(quantity) as quantity, count(distinct id) as orders, sum(total) as total
  from lines group by item
), baskets as (
  select distinct id, item from lines
)
select jsonb_build_object(
  'orders', (select count(*) from sold),
  'subtotal', (select coalesce(sum(subtotal), 0) from sold),
  'products', (select coalesce(jsonb_agg(jsonb_build_object('item', p.item, 'name', p.name, 'names', p.names,
      'category', c.name, 'active', i.is_active, 'quantity', p.quantity, 'orders', p.orders, 'total', p.total)
      order by p.total desc, p.item), '[]')
    from products p left join public.menu_items i on i.id::text = p.item left join public.menu_categories c on c.id = i.category_id),
  'choices', (select coalesce(jsonb_agg(to_jsonb(x) order by x.quantity desc, x.name), '[]') from (
    select ch as name, sum(l.quantity) as quantity, count(distinct l.id) as orders
    from lines l, jsonb_array_elements_text(l.choices) ch group by ch order by 2 desc limit 30) x),
  'pairs', (select coalesce(jsonb_agg(to_jsonb(x) order by x.orders desc, x.a, x.b), '[]') from (
    select a.item as a, b.item as b, count(*) as orders from baskets a join baskets b on b.id = a.id and b.item > a.item
    group by 1, 2 order by 3 desc, 1, 2 limit 15) x)
) $$;

-- A customer is a phone number. First purchase means the first in the whole history, not in the period.
create function public.report_customers(p_from timestamptz, p_to timestamptz, p_test boolean, p_now timestamptz) returns jsonb
language sql stable set search_path = '' as $$
with sales as materialized (
  select customer_phone as phone, customer_name as name, total, money_at,
    lag(money_at) over (partition by customer_phone order by money_at, id) as before,
    row_number() over (partition by customer_phone order by money_at, id) as nth
  from public.order_facts where sale and money_at < p_now and (p_test or not test)
), people as materialized (
  select phone, min(money_at) as first, max(money_at) as last,
    min(money_at) filter (where nth = 2) as second,
    count(*) filter (where money_at < p_to) as until_end,
    count(*) filter (where money_at >= p_from and money_at < p_to) as orders,
    coalesce(sum(total) filter (where money_at >= p_from and money_at < p_to), 0) as total,
    sum(total) as lifetime, count(*) as lifetime_orders
  from sales group by phone
), active as (select * from people where orders > 0),
months as (
  select date_trunc('month', public.report_clock(first)) as cohort, phone from people
  where first >= (date_trunc('month', public.report_clock(p_now)) - interval '5 months' + interval '6 hours') at time zone 'Asia/Riyadh'
), kept as (
  select m.cohort, (extract(year from age(date_trunc('month', public.report_clock(s.money_at)), m.cohort)) * 12
      + extract(month from age(date_trunc('month', public.report_clock(s.money_at)), m.cohort)))::int as month,
    count(distinct m.phone) as customers
  from months m join sales s on s.phone = m.phone group by 1, 2
)
select jsonb_build_object(
  'customers', (select count(*) from active),
  'new', (select count(*) from active where first >= p_from),
  'returning', (select count(*) from active where first < p_from),
  'repeat', (select count(*) from active where until_end >= 2),
  'orders', (select coalesce(sum(orders), 0) from active),
  'total', (select coalesce(sum(total), 0) from active),
  'gap_days', (select round(avg(extract(epoch from money_at - before)) / 86400, 1) from sales where before is not null and money_at >= p_from and money_at < p_to),
  'gaps', (select count(*) from sales where before is not null and money_at >= p_from and money_at < p_to),
  'second', (select count(*) from active where first >= p_from and second is not null),
  'frequency', (select jsonb_build_array(count(*) filter (where orders = 1), count(*) filter (where orders = 2),
      count(*) filter (where orders between 3 and 5), count(*) filter (where orders > 5)) from active),
  'spending', (select jsonb_build_array(count(*) filter (where total < 5000), count(*) filter (where total >= 5000 and total < 10000),
      count(*) filter (where total >= 10000 and total < 20000), count(*) filter (where total >= 20000 and total < 50000),
      count(*) filter (where total >= 50000)) from active),
  'known', (select count(*) from people),
  'quiet', (select jsonb_build_array(count(*) filter (where last < p_now - interval '30 days'), count(*) filter (where last < p_now - interval '60 days'),
      count(*) filter (where last < p_now - interval '90 days')) from people),
  'cohorts', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(cohort, 'YYYY-MM'), 'kept', k) order by cohort), '[]')
    from (select cohort, jsonb_object_agg(month, customers) as k from kept group by cohort) x),
  'top', (select coalesce(jsonb_agg(to_jsonb(t) order by t.total desc, t.phone), '[]') from (
    select a.phone, (select s.name from sales s where s.phone = a.phone order by s.money_at desc limit 1) as name,
      a.orders, a.total, a.lifetime, a.lifetime_orders, a.last from active a order by a.total desc, a.phone limit 20) t)
) $$;

-- Our orders against what Moyasar says. Matched by Moyasar's own ids only, and every amount must be equal to the halala.
create function public.reconcile(p_from timestamptz, p_to timestamptz, p_test boolean)
returns table (kind text, reference text, order_id uuid, order_no bigint, at timestamptz, expected integer, actual integer, detail text)
language sql stable set search_path = '' as $$
with ours as (
  select f.id, f.order_no, f.payment_id, f.total, f.status, f.refund_state, f.money_at, f.created_at, f.closed_at, f.test,
    exists (select 1 from public.orders d where d.payment_id = f.payment_id and d.id <> f.id) as twice
  from public.order_facts f
  where f.money_at >= p_from and f.money_at < p_to and f.method = 'electronic' and f.test = p_test
), checked as (
  select o.*, p.id as found, p.synced_at, p.status as p_status, p.amount, p.currency, p.refunded,
    l.settlement_id, l.payment_amount, l.amount as settled, l.fee as settled_fee,
    exists (select 1 from public.provider_syncs s where s.finished_at is not null and s.test = o.test
      and s.from_at <= o.created_at and s.to_at >= o.money_at) as read
  from ours o left join public.provider_payments p on p.id = o.payment_id
  left join lateral (select * from public.provider_settlement_lines x where x.payment_id = o.payment_id and x.type = 'payment' order by x.settlement_id, x.line limit 1) l on true
)
select case
    when twice then 'DUPLICATE_REFERENCE'
    when found is null and read then 'PAYMENT_NOT_FOUND'
    when found is null then 'INSUFFICIENT_DATA'
    when p_status not in ('paid', 'captured', 'refunded') then 'PAYMENT_NOT_FOUND'
    when currency <> 'SAR' or amount <> total then 'AMOUNT_MISMATCH'
    -- Read before the order was rejected, so it says nothing about the refund yet.
    when refund_state is not null and synced_at < public.report_refunded_at(id, closed_at) then 'INSUFFICIENT_DATA'
    when refund_state = 'completed' and refunded <> total then 'REFUND_MISMATCH'
    when refund_state is null and refunded <> 0 then 'REFUND_MISMATCH'
    when refund_state in ('pending', 'failed') and refunded <> 0 then 'REFUND_MISMATCH'
    when refund_state in ('pending', 'failed') then 'PENDING_REFUND'
    when settlement_id is not null and (payment_amount <> total or settled <> payment_amount - settled_fee) then 'SETTLEMENT_MISMATCH'
    else 'MATCHED' end,
  payment_id, id, order_no::bigint, money_at,
  -- For a rejected order both amounts are about the refund: what must go back, and what went back.
  total,
  case when found is null then null
       when p_status not in ('paid', 'captured', 'refunded') then 0
       when refund_state is not null and amount = total then refunded
       when refund_state is null and refunded <> 0 and amount = total then total - refunded
       when settlement_id is not null and payment_amount <> total then payment_amount
       else amount end,
  case when found is not null and p_status not in ('paid', 'captured', 'refunded') then p_status end
from checked
union all
-- Money at Moyasar that no order of ours holds.
select case when o.id is null then 'ORDER_NOT_FOUND' else 'UNEXPECTED_PAYMENT' end,
  p.id, o.id, o.order_no::bigint, p.created_at, 0, p.amount - p.refunded, case when o.id is not null then o.payment_status end
from public.provider_payments p
left join public.orders o on o.id::text = p.order_ref or (p.order_ref is null and o.invoice_id = p.invoice_id)
where p.created_at >= p_from and p.created_at < p_to and p.test = p_test and p.status in ('paid', 'captured', 'refunded')
  and not exists (select 1 from public.orders x where x.payment_id = p.id)
union all
-- A settlement whose lines do not add up to it.
select case when s.lines = x.n then 'SETTLEMENT_MISMATCH' else 'INSUFFICIENT_DATA' end,
  s.id, null, null, s.created_at, s.amount, x.total::int, 'settlement'
from public.provider_settlements s
cross join lateral (select count(*) n, coalesce(sum(l.amount), 0) total from public.provider_settlement_lines l where l.settlement_id = s.id) x
where s.created_at >= p_from and s.created_at < p_to and s.test = p_test and (x.total <> s.amount or x.n <> s.lines) $$;

create function public.report_reconciliation(p_from timestamptz, p_to timestamptz, p_test boolean, p_kind text, p_limit integer, p_offset integer)
returns jsonb language sql stable set search_path = '' as $$
with found as materialized (select * from public.reconcile(p_from, p_to, p_test))
select jsonb_build_object(
  'counts', (select coalesce(jsonb_object_agg(kind, jsonb_build_object('orders', n, 'total', t)), '{}')
    from (select kind, count(*) n, coalesce(sum(expected), 0) t from found group by kind) c),
  'total', (select count(*) from found where p_kind is null or kind = p_kind),
  'rows', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from (select * from found where p_kind is null or kind = p_kind
    order by kind = 'MATCHED', at desc, reference limit p_limit offset p_offset) r)
) $$;

create function public.report_finance(p_from timestamptz, p_to timestamptz, p_test boolean) returns jsonb
language sql stable set search_path = '' as $$
with card as (
  select f.id, f.total, f.refund_state, p.id as found, p.amount, p.refunded, p.fee as estimate, l.fee as final, l.settlement_id
  from public.order_facts f left join public.provider_payments p on p.id = f.payment_id
  left join lateral (select x.fee, x.settlement_id from public.provider_settlement_lines x where x.payment_id = f.payment_id and x.type = 'payment' order by x.settlement_id, x.line limit 1) l on true
  where f.money_at >= p_from and f.money_at < p_to and f.method = 'electronic' and (p_test or not f.test)
), refunds as (
  select f.total, f.refund_state, f.closed_at, case when f.refund_state = 'completed' then public.report_refunded_at(f.id, f.closed_at) end as done_at
  from public.order_facts f where f.status = 'rejected' and f.closed_at < p_to and f.refund_state is not null and (p_test or not f.test)
), owed as (
  select total from public.order_facts where method = 'pickup' and outcome = 'open' and (p_test or not test)
)
select jsonb_build_object(
  'refunded', (select coalesce(sum(total), 0) from refunds where done_at >= p_from and done_at < p_to),
  'refunded_orders', (select count(*) from refunds where done_at >= p_from and done_at < p_to),
  'pending', (select coalesce(sum(total), 0) from refunds where refund_state = 'pending'),
  'pending_orders', (select count(*) from refunds where refund_state = 'pending'),
  'failed', (select coalesce(sum(total), 0) from refunds where refund_state = 'failed'),
  'failed_orders', (select count(*) from refunds where refund_state = 'failed'),
  'owed', (select coalesce(sum(total), 0) from owed), 'owed_orders', (select count(*) from owed),
  'card_orders', (select count(*) from card), 'known', (select count(found) from card),
  'fee_known', (select count(coalesce(final, estimate)) from card), 'fee_final', (select count(final) from card),
  'fee', (select coalesce(sum(coalesce(final, estimate)), 0) from card),
  'expected', (select coalesce(sum(amount - estimate), 0) from card where settlement_id is null and refunded = 0 and estimate is not null),
  'expected_orders', (select count(*) from card where settlement_id is null and refunded = 0 and estimate is not null),
  'settled', (select coalesce(sum(amount - fee), 0) from public.provider_settlements where created_at >= p_from and created_at < p_to and test = p_test),
  'settlements', (select count(*) from public.provider_settlements where created_at >= p_from and created_at < p_to and test = p_test),
  'sync', (select to_jsonb(s) from (select finished_at, from_at, to_at, settlements_ok from public.provider_syncs
      where finished_at is not null and test = p_test order by id desc limit 1) s),
  'cases', (select count(*) from public.finance_cases where status <> 'resolved' and test = p_test),
  'case_amount', (select coalesce(sum(abs(coalesce(actual, 0) - coalesce(expected, 0))), 0) from public.finance_cases where status <> 'resolved' and test = p_test)
) $$;

-- The orders behind a figure. Its total and count are the figure itself. p_list is a fixed word, never a column name.
create function public.report_orders(p_list text, p_from timestamptz, p_to timestamptz, p_test boolean, p_filter jsonb, p_limit integer, p_offset integer)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  -- Which time decides the period: the same one as in the figure this list explains.
  moment text := case when p_list in ('gross', 'sales') then 'f.money_at' when p_list = 'reversed' then 'f.closed_at'
    when p_list = 'refunds' then 'case when f.refund_state = ''completed'' then public.report_refunded_at(f.id, f.closed_at) else f.closed_at end'
    else 'f.arrived_at' end;
  inside text := case when p_list = 'owed' then 'true'
    -- A refund that did not arrive stays open, however old it is.
    when p_list = 'refunds' then format('(%1$s) < $2 and ((%1$s) >= $1 or f.refund_state <> ''completed'')', moment)
    else format('%1$s >= $1 and %1$s < $2', moment) end;
  which text := case p_list
    when 'gross' then 'true' when 'sales' then 'f.sale'
    when 'reversed' then 'f.status = ''rejected'' and f.reversed_at is not null'
    when 'refunds' then 'f.status = ''rejected'' and f.refund_state is not null'
    when 'arrived' then 'true' when 'completed' then 'f.outcome = ''completed''' when 'rejected' then 'f.outcome = ''rejected'''
    when 'cancelled' then 'f.outcome = ''cancelled''' when 'no_show' then 'f.outcome = ''no_show'''
    when 'lost' then 'f.status = ''rejected''' when 'prepared' then 'f.prepare_s is not null'
    when 'owed' then 'f.method = ''pickup'' and f.outcome = ''open''' end;
  result jsonb;
begin
  if which is null then raise exception 'unknown list'; end if;
  execute format($q$
    with found as materialized (
      select f.id, f.order_no, f.customer_name, f.customer_phone, f.kind, f.method, f.outcome, f.status, f.payment_status, f.payment_id, f.refund_state,
        f.subtotal, f.delivery_fee, f.total, f.reject_reason, f.prepare_s, f.accept_s, f.test, f.created_at, f.closed_at, %1$s as at
      from public.order_facts f
      where (%2$s) and ($3 or not f.test) and (%3$s)
        and ($4 ->> 'kind' is null or f.kind = $4 ->> 'kind')
        and ($4 ->> 'method' is null or f.method = $4 ->> 'method')
        and ($4 ->> 'reason' is null or coalesce(nullif(trim(f.reject_reason), ''), 'بدون سبب') = $4 ->> 'reason')
        and ($4 ->> 'refund' is null or coalesce(f.refund_state, 'none') = $4 ->> 'refund')
        and ($4 ->> 'item' is null or f.items @> jsonb_build_array(jsonb_build_object('item_id', $4 ->> 'item')))
        and ($4 ->> 'weekday' is null or extract(dow from public.report_clock(%1$s)) = ($4 ->> 'weekday')::int)
        and ($4 ->> 'hour' is null or extract(hour from public.report_clock(%1$s)) = ($4 ->> 'hour')::int)
        and ($4 ->> 'min' is null or f.total >= ($4 ->> 'min')::int)
        and ($4 ->> 'max' is null or f.total <= ($4 ->> 'max')::int)
        -- «open»: a difference nobody closed. «unknown»: Moyasar's side was not read.
        and ($4 ->> 'check' is null or case $4 ->> 'check'
          when 'open' then exists (select 1 from public.finance_cases c where c.reference = f.payment_id and c.status <> 'resolved')
          when 'unknown' then f.method = 'electronic' and not exists (select 1 from public.provider_payments p where p.id = f.payment_id)
          else f.method = 'electronic' and exists (select 1 from public.provider_payments p where p.id = f.payment_id)
            and not exists (select 1 from public.finance_cases c where c.reference = f.payment_id) end)
        and ($4 ->> 'search' is null or f.order_no::text = $4 ->> 'search' or f.payment_id = $4 ->> 'search' or f.customer_phone = $4 ->> 'search')
    ), page as (
      select * from found order by %4$s at desc, order_no desc limit $5 offset $6
    )
    select jsonb_build_object('total', (select count(*) from found), 'sum', (select coalesce(sum(total), 0) from found),
      'products', (select coalesce(sum(subtotal), 0) from found), 'delivery', (select coalesce(sum(delivery_fee), 0) from found),
      'rows', (select coalesce(jsonb_agg(to_jsonb(r) order by %4$s r.at desc, r.order_no desc), '[]') from (
        select page.*, p.id is not null as known, p.refunded, l.settlement_id, coalesce(l.fee, p.fee) as fee, l.fee is not null as fee_final,
          -- The same rule as in reconcile().
          (select c.kind from public.finance_cases c where c.reference = page.payment_id order by c.id desc limit 1) as difference,
          case when page.refund_state is not null then (select count(*) from public.order_events e where e.order_id = page.id and e.event in ('refunded', 'refund_failed')) end as attempts,
          case when page.refund_state is not null then (select e.actor from public.order_events e where e.order_id = page.id and e.event in ('refunded', 'refund_failed') order by e.id desc limit 1) end as refund_by,
          case when page.refund_state = 'completed' then public.report_refunded_at(page.id, page.closed_at) end as refunded_at
        from page left join public.provider_payments p on p.id = page.payment_id
        left join lateral (select x.fee, x.settlement_id from public.provider_settlement_lines x where x.payment_id = page.payment_id and x.type = 'payment' order by x.settlement_id, x.line limit 1) l on true) r))
  $q$, moment, inside, which, case when p_list = 'prepared' then 'prepare_s desc,' else '' end)
  into result using p_from, p_to, p_test, coalesce(p_filter, '{}'::jsonb), p_limit, p_offset;
  return result;
end $$;

-- Moyasar's side of one payment.
create function public.report_payment(p_id text) returns jsonb
language sql stable set search_path = '' as $$
select jsonb_build_object(
  'payment', (select to_jsonb(p) from public.provider_payments p where p.id = p_id),
  'lines', (select coalesce(jsonb_agg(to_jsonb(l) || jsonb_build_object('settled_at', s.created_at) order by s.created_at, l.line), '[]')
    from public.provider_settlement_lines l join public.provider_settlements s on s.id = l.settlement_id where l.payment_id = p_id),
  'events', (select coalesce(jsonb_agg(jsonb_build_object('event', e.event, 'actor', e.actor, 'at', e.created_at) order by e.id), '[]')
    from public.order_events e join public.orders o on o.id = e.order_id where o.payment_id = p_id and p_id <> 'at_pickup')
) $$;

create function public.report_settlements(p_from timestamptz, p_to timestamptz, p_test boolean) returns jsonb
language sql stable set search_path = '' as $$
select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]') from (
  select s.id, s.amount, s.fee, s.created_at, s.lines, l.found, l.total, l.fees
  from public.provider_settlements s cross join lateral (
    select count(*) as found, coalesce(sum(amount), 0) as total, coalesce(sum(fee), 0) as fees
    from public.provider_settlement_lines where settlement_id = s.id) l
  where s.created_at >= p_from and s.created_at < p_to and s.test = p_test) x $$;

-- Reading Moyasar, step by step.
create function public.sync_start(p_from timestamptz, p_to timestamptz, p_test boolean, p_actor text) returns bigint
language sql volatile set search_path = '' as
$$ insert into public.provider_syncs (from_at, to_at, test, actor) values (p_from, p_to, p_test, p_actor) returning id $$;

create function public.sync_read(p_id bigint) returns jsonb language sql stable set search_path = '' as
$$ select to_jsonb(s) from public.provider_syncs s where s.id = p_id $$;

create function public.sync_payments(p_id bigint, p_payments jsonb, p_next integer) returns void
language plpgsql volatile set search_path = '' as $$
declare is_test boolean;
begin
  select test into strict is_test from public.provider_syncs where id = p_id and stage = 'payments' for update;
  insert into public.provider_payments as old (id, status, amount, currency, fee, refunded, refunded_at, invoice_id, order_ref, method, test, created_at)
  select x.id, x.status, x.amount, x.currency, x.fee, coalesce(x.refunded, 0), x.refunded_at, x.invoice_id, x.order_ref, x.method, is_test, x.created_at
  from jsonb_to_recordset(p_payments) as x(id text, status text, amount int, currency text, fee int, refunded int, refunded_at timestamptz,
    invoice_id text, order_ref text, method text, created_at timestamptz)
  on conflict (id) do update set status = excluded.status, amount = excluded.amount, fee = excluded.fee, refunded = excluded.refunded,
    refunded_at = excluded.refunded_at, synced_at = now();
  update public.provider_syncs set page = coalesce(p_next, 1), stage = case when p_next is null then 'settlements' else 'payments' end where id = p_id;
end $$;

-- Settlements already stored with all their lines. They never change at Moyasar.
create function public.sync_known(p_ids text[]) returns jsonb language sql stable set search_path = '' as $$
select coalesce(jsonb_agg(s.id), '[]') from public.provider_settlements s where s.id = any (p_ids)
  and s.lines = (select count(*) from public.provider_settlement_lines l where l.settlement_id = s.id) $$;

create function public.sync_settlement(p_id bigint, p_settlement jsonb, p_lines jsonb) returns void
language plpgsql volatile set search_path = '' as $$
declare is_test boolean;
begin
  select test into strict is_test from public.provider_syncs where id = p_id and stage = 'settlements' for update;
  insert into public.provider_settlements (id, amount, fee, currency, lines, test, created_at)
  select x.id, x.amount, coalesce(x.fee, 0), x.currency, x.lines, is_test, x.created_at
  from jsonb_to_record(p_settlement) as x(id text, amount int, fee int, currency text, lines int, created_at timestamptz)
  on conflict (id) do update set amount = excluded.amount, fee = excluded.fee, lines = excluded.lines, synced_at = now();
  insert into public.provider_settlement_lines (settlement_id, line, payment_id, type, payment_amount, amount, fee)
  select p_settlement ->> 'id', x.line, x.payment_id, x.type, x.payment_amount, x.amount, coalesce(x.fee, 0)
  from jsonb_to_recordset(p_lines) as x(line int, payment_id text, type text, payment_amount int, amount int, fee int)
  on conflict do nothing;
end $$;

-- p_next null ends the reading and writes down every difference that is not known yet.
create function public.sync_next(p_id bigint, p_next integer, p_settlements_ok boolean) returns integer
language plpgsql volatile set search_path = '' as $$
declare s public.provider_syncs; found_now integer := 0;
begin
  select * into strict s from public.provider_syncs where id = p_id and stage = 'settlements' for update;
  if p_next is not null then
    update public.provider_syncs set page = p_next where id = p_id;
    return 0;
  end if;
  update public.provider_syncs set stage = 'done', finished_at = now(), settlements_ok = p_settlements_ok where id = p_id;
  insert into public.finance_cases (kind, reference, order_id, expected, actual, test)
  select r.kind, r.reference, r.order_id, r.expected, r.actual, s.test from public.reconcile(s.from_at, s.to_at, s.test) r
  where r.kind not in ('MATCHED', 'INSUFFICIENT_DATA') and r.reference is not null
  on conflict (kind, reference) do nothing;
  get diagnostics found_now = row_count;
  return found_now;
end $$;

create function public.case_list(p_test boolean, p_status text, p_limit integer, p_offset integer) returns jsonb
language sql stable set search_path = '' as $$
with found as materialized (
  select c.*, o.order_no from public.finance_cases c left join public.orders o on o.id = c.order_id
  where c.test = p_test and (p_status is null or c.status = p_status))
select jsonb_build_object(
  'total', (select count(*) from found),
  'counts', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.finance_cases where test = p_test group by status) s),
  'rows', (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('events', (select coalesce(jsonb_agg(to_jsonb(e) order by e.id), '[]')
      from public.finance_case_events e where e.case_id = r.id)) order by r.detected_at desc, r.id desc), '[]')
    from (select * from found order by detected_at desc, id desc limit p_limit offset p_offset) r)) $$;

-- False when someone else changed it first.
create function public.case_review(p_id bigint, p_seen text, p_status text, p_note text, p_actor text) returns boolean
language plpgsql volatile set search_path = '' as $$
begin
  update public.finance_cases set status = p_status where id = p_id and status = p_seen;
  if not found then return false; end if;
  insert into public.finance_case_events (case_id, status, note, actor) values (p_id, p_status, nullif(trim(p_note), ''), p_actor);
  return true;
end $$;

create function public.closing_list(p_date date, p_limit integer) returns jsonb language sql stable set search_path = '' as $$
select coalesce(jsonb_agg(to_jsonb(c) order by c.id desc), '[]') from (
  select * from public.daily_closings where p_date is null or business_date = p_date order by id desc limit p_limit) c $$;

-- p_seen: the last row the employee saw for that day. False when there is a newer one.
create function public.closing_add(p_date date, p_kind text, p_seen bigint, p_snapshot jsonb, p_declared integer, p_note text, p_actor text) returns boolean
language plpgsql volatile set search_path = '' as $$
declare newest public.daily_closings;
begin
  perform pg_advisory_xact_lock(hashtext('closing ' || p_date));
  select * into newest from public.daily_closings where business_date = p_date order by id desc limit 1;
  if newest.id is distinct from p_seen or coalesce(newest.kind, 'reopened') = p_kind then return false; end if;
  insert into public.daily_closings (business_date, kind, snapshot, declared, note, actor)
  values (p_date, p_kind, p_snapshot, p_declared, nullif(trim(p_note), ''), p_actor);
  return true;
end $$;

-- Business days from p_from until the day before p_to with money taken that nobody closed.
create function public.closing_missing(p_from date, p_to date, p_test boolean) returns jsonb language sql stable set search_path = '' as $$
select coalesce(jsonb_agg(d order by d desc), '[]') from (
  select distinct public.report_clock(money_at)::date as d from public.order_facts
  where money_at >= ((p_from + time '06:00') at time zone 'Asia/Riyadh') and money_at < ((p_to + time '06:00') at time zone 'Asia/Riyadh') and (p_test or not test)
) days where coalesce((select c.kind from public.daily_closings c where c.business_date = d order by c.id desc limit 1), 'reopened') = 'reopened' $$;

create function public.target_list() returns jsonb language sql stable set search_path = '' as
$$ select coalesce(jsonb_agg(to_jsonb(t) order by t.valid_from, t.id), '[]') from public.sales_targets t $$;
create function public.target_add(p_metric text, p_period text, p_value integer, p_from date, p_actor text) returns void
language sql volatile set search_path = '' as
$$ insert into public.sales_targets (metric, period, value, valid_from, actor) values (p_metric, p_period, p_value, p_from, p_actor) $$;

create function public.export_list() returns jsonb language sql stable set search_path = '' as
$$ select coalesce(jsonb_agg(to_jsonb(e) order by e.id desc), '[]') from (select * from public.report_exports order by id desc limit 100) e $$;
create function public.export_add(p_report text, p_format text, p_period text, p_rows integer, p_actor text) returns void
language sql volatile set search_path = '' as
$$ insert into public.report_exports (report, format, period, row_count, actor) values (p_report, p_format, p_period, p_rows, p_actor) $$;

-- Nobody but the server may run any of these.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
    and (p.proname like 'report\_%' or p.proname like 'sync\_%' or p.proname like 'case\_%' or p.proname like 'closing\_%'
      or p.proname like 'target\_%' or p.proname like 'export\_%' or p.proname = 'reconcile') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
