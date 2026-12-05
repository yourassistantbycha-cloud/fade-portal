-- FADE · Langkah 1: struktur database (gabungan 18 migrasi, urut nama file)
-- Jalankan sekali di Supabase > SQL Editor pada project BARU.

-- ================= 202611250001_fade_backend_access.sql =================
begin;

grant usage on schema public to authenticated;
grant usage on schema public to anon;

create table if not exists public.fade_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  app_role text not null check (app_role in ('admin', 'sales_manager', 'sales')),
  sales_id text,
  display_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fade_profiles_sales_role_check
    check ((app_role = 'sales' and sales_id is not null) or (app_role <> 'sales' and sales_id is null))
);

create table if not exists public.fade_sales (
  id text primary key,
  name text not null,
  username text not null unique,
  is_active boolean not null default true,
  target_monthly integer not null default 0 check (target_monthly >= 0),
  data jsonb not null default '{}'::jsonb
);

create table if not exists public.fade_stores (
  id text primary key,
  name text not null,
  partner_type text,
  account_status text,
  data jsonb not null default '{}'::jsonb
);

create table if not exists public.fade_invoices (
  id text primary key,
  sales_id text not null references public.fade_sales (id),
  store_id text references public.fade_stores (id),
  store_name text not null,
  invoice_date date not null,
  invoice_total numeric(14, 2) not null default 0 check (invoice_total >= 0),
  paid_total numeric(14, 2) not null default 0 check (paid_total >= 0),
  outstanding numeric(14, 2) not null default 0 check (outstanding >= 0),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists fade_invoices_date_idx on public.fade_invoices (invoice_date desc);
create index if not exists fade_invoices_sales_date_idx on public.fade_invoices (sales_id, invoice_date desc);
create index if not exists fade_invoices_store_date_idx on public.fade_invoices (store_id, invoice_date desc);

create table if not exists public.fade_targets (
  sales_id text not null references public.fade_sales (id) on delete cascade,
  period date not null,
  target_qty integer not null default 0 check (target_qty >= 0),
  data jsonb not null default '{}'::jsonb,
  primary key (sales_id, period)
);

create table if not exists public.fade_rewards (
  id text primary key,
  store_id text not null references public.fade_stores (id) on delete cascade,
  period date not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists fade_rewards_store_period_idx on public.fade_rewards (store_id, period desc);

create or replace function public.fade_current_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.app_role
  from public.fade_profiles as p
  where p.user_id = auth.uid()
$$;

create or replace function public.fade_current_sales_id()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.sales_id
  from public.fade_profiles as p
  where p.user_id = auth.uid()
$$;

revoke all on function public.fade_current_role() from public, anon;
revoke all on function public.fade_current_sales_id() from public, anon;
grant execute on function public.fade_current_role() to authenticated;
grant execute on function public.fade_current_sales_id() to authenticated;

alter table public.fade_profiles enable row level security;
alter table public.fade_sales enable row level security;
alter table public.fade_stores enable row level security;
alter table public.fade_invoices enable row level security;
alter table public.fade_targets enable row level security;
alter table public.fade_rewards enable row level security;

drop policy if exists fade_profiles_read_self_or_admin on public.fade_profiles;
create policy fade_profiles_read_self_or_admin on public.fade_profiles
  for select to authenticated
  using (user_id = auth.uid() or public.fade_current_role() = 'admin');

drop policy if exists fade_sales_read_by_role on public.fade_sales;
create policy fade_sales_read_by_role on public.fade_sales
  for select to authenticated
  using (
    public.fade_current_role() in ('admin', 'sales_manager')
    or id = public.fade_current_sales_id()
  );

drop policy if exists fade_sales_admin_write on public.fade_sales;
create policy fade_sales_admin_write on public.fade_sales
  for all to authenticated
  using (public.fade_current_role() = 'admin')
  with check (public.fade_current_role() = 'admin');

drop policy if exists fade_stores_read_by_role on public.fade_stores;
create policy fade_stores_read_by_role on public.fade_stores
  for select to authenticated
  using (
    public.fade_current_role() in ('admin', 'sales_manager')
    or exists (
      select 1
      from public.fade_invoices as i
      where i.store_id = fade_stores.id
        and i.sales_id = public.fade_current_sales_id()
    )
  );

drop policy if exists fade_stores_admin_write on public.fade_stores;
create policy fade_stores_admin_write on public.fade_stores
  for all to authenticated
  using (public.fade_current_role() = 'admin')
  with check (public.fade_current_role() = 'admin');

drop policy if exists fade_invoices_read_by_role on public.fade_invoices;
create policy fade_invoices_read_by_role on public.fade_invoices
  for select to authenticated
  using (
    public.fade_current_role() in ('admin', 'sales_manager')
    or sales_id = public.fade_current_sales_id()
  );

drop policy if exists fade_invoices_admin_write on public.fade_invoices;
create policy fade_invoices_admin_write on public.fade_invoices
  for all to authenticated
  using (public.fade_current_role() = 'admin')
  with check (public.fade_current_role() = 'admin');

drop policy if exists fade_targets_read_by_role on public.fade_targets;
create policy fade_targets_read_by_role on public.fade_targets
  for select to authenticated
  using (
    public.fade_current_role() in ('admin', 'sales_manager')
    or sales_id = public.fade_current_sales_id()
  );

drop policy if exists fade_targets_admin_write on public.fade_targets;
create policy fade_targets_admin_write on public.fade_targets
  for all to authenticated
  using (public.fade_current_role() = 'admin')
  with check (public.fade_current_role() = 'admin');

drop policy if exists fade_rewards_read_by_role on public.fade_rewards;
create policy fade_rewards_read_by_role on public.fade_rewards
  for select to authenticated
  using (
    public.fade_current_role() in ('admin', 'sales_manager')
    or exists (
      select 1
      from public.fade_invoices as i
      where i.store_id = fade_rewards.store_id
        and i.sales_id = public.fade_current_sales_id()
    )
  );

drop policy if exists fade_rewards_admin_write on public.fade_rewards;
create policy fade_rewards_admin_write on public.fade_rewards
  for all to authenticated
  using (public.fade_current_role() = 'admin')
  with check (public.fade_current_role() = 'admin');

revoke all on public.fade_profiles, public.fade_sales, public.fade_stores,
  public.fade_invoices, public.fade_targets, public.fade_rewards from anon;
grant select on public.fade_profiles, public.fade_sales, public.fade_stores,
  public.fade_invoices, public.fade_targets, public.fade_rewards to authenticated;
grant insert, update, delete on public.fade_sales, public.fade_stores,
  public.fade_invoices, public.fade_targets, public.fade_rewards to authenticated;

commit;

-- ================= 202611260002_fade_consignment.sql =================
begin;

create table if not exists public.fade_consignment_balances (
  id text primary key,
  client_id text not null,
  store_name text not null,
  sales_id text,
  sales_name text not null default '',
  sku text not null,
  product_name text not null default '',
  category text not null default '',
  qty_consigned integer not null default 0 check (qty_consigned >= 0),
  qty_paid integer not null default 0 check (qty_paid >= 0),
  qty_returned integer not null default 0 check (qty_returned >= 0),
  qty_remaining integer not null default 0 check (qty_remaining >= 0),
  remaining_value numeric(14, 2) not null default 0 check (remaining_value >= 0),
  physical_qty integer check (physical_qty is null or physical_qty >= 0),
  stock_status text not null default '',
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists fade_consignment_store_idx
  on public.fade_consignment_balances (store_name, sku);
create index if not exists fade_consignment_sales_idx
  on public.fade_consignment_balances (sales_id, store_name, sku);

alter table public.fade_consignment_balances enable row level security;
revoke all on public.fade_consignment_balances from anon;
grant select on public.fade_consignment_balances to authenticated;

drop policy if exists fade_consignment_read_by_role on public.fade_consignment_balances;
create policy fade_consignment_read_by_role on public.fade_consignment_balances
  for select to authenticated
  using (
    public.fade_current_role() in ('admin', 'sales_manager')
    or sales_id = public.fade_current_sales_id()
  );

create or replace function public.fade_replace_consignment_balances(payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.fade_current_role() is distinct from 'admin' then
    raise exception 'Only Admin can replace consignment balances';
  end if;

  if jsonb_typeof(payload) is distinct from 'array' then
    raise exception 'Consignment payload must be an array';
  end if;

  delete from public.fade_consignment_balances;

  insert into public.fade_consignment_balances (
    id, client_id, store_name, sales_id, sales_name, sku, product_name,
    category, qty_consigned, qty_paid, qty_returned, qty_remaining,
    remaining_value, physical_qty, stock_status, data, updated_at
  )
  select
    row_data.id, row_data.client_id, row_data.store_name, row_data.sales_id,
    coalesce(row_data.sales_name, ''), row_data.sku, coalesce(row_data.product_name, ''),
    coalesce(row_data.category, ''), coalesce(row_data.qty_consigned, 0),
    coalesce(row_data.qty_paid, 0), coalesce(row_data.qty_returned, 0),
    coalesce(row_data.qty_remaining, 0), coalesce(row_data.remaining_value, 0),
    row_data.physical_qty, coalesce(row_data.stock_status, ''),
    coalesce(row_data.data, '{}'::jsonb), now()
  from jsonb_to_recordset(payload) as row_data(
    id text, client_id text, store_name text, sales_id text, sales_name text,
    sku text, product_name text, category text, qty_consigned integer,
    qty_paid integer, qty_returned integer, qty_remaining integer,
    remaining_value numeric, physical_qty integer, stock_status text, data jsonb
  );
end;
$$;

revoke all on function public.fade_replace_consignment_balances(jsonb) from public, anon;
grant execute on function public.fade_replace_consignment_balances(jsonb) to authenticated;

commit;

-- ================= 202611270001_fade_upload_history.sql =================
begin;

create table if not exists public.fade_upload_history (
  id text primary key,
  uploaded_at timestamptz not null,
  filename text not null,
  rows_ingested integer not null default 0 check (rows_ingested >= 0),
  valid_count integer not null default 0 check (valid_count >= 0),
  invalid_count integer not null default 0 check (invalid_count >= 0),
  uploaded_by text not null default 'Admin',
  status text not null check (status in ('Success', 'Failed', 'RolledBack')),
  has_snapshot boolean not null default false,
  previous_count integer not null default 0 check (previous_count >= 0),
  previous_upload_id text,
  notes text not null default '',
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

create index if not exists fade_upload_history_uploaded_at_idx
  on public.fade_upload_history (uploaded_at desc);

alter table public.fade_upload_history enable row level security;
revoke all on public.fade_upload_history from anon;
grant select, insert, update, delete on public.fade_upload_history to authenticated;

drop policy if exists fade_upload_history_admin_only on public.fade_upload_history;
create policy fade_upload_history_admin_only on public.fade_upload_history
  for all to authenticated
  using (public.fade_current_role() = 'admin')
  with check (public.fade_current_role() = 'admin');

commit;

-- ================= 202611300001_fade_invoice_attribution_scope.sql =================
begin;

alter table public.fade_invoices alter column sales_id drop not null;

update public.fade_sales
set name = 'Ronald', username = 'sales_ronald'
where id = 'SLS-ROL';

update public.fade_profiles as p
set display_name = 'Ronald', updated_at = now()
where p.sales_id = 'SLS-ROL';

create or replace function public.fade_current_sales_name()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.name
  from public.fade_sales as s
  where s.id = public.fade_current_sales_id()
$$;

revoke all on function public.fade_current_sales_name() from public, anon;
grant execute on function public.fade_current_sales_name() to authenticated;

create or replace function public.fade_sales_name_matches(candidate text, current_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    case when lower(btrim(coalesce(candidate, ''))) = 'roland' then 'ronald' else lower(btrim(coalesce(candidate, ''))) end
    =
    case when lower(btrim(coalesce(current_name, ''))) = 'roland' then 'ronald' else lower(btrim(coalesce(current_name, ''))) end
$$;

revoke all on function public.fade_sales_name_matches(text, text) from public, anon;
grant execute on function public.fade_sales_name_matches(text, text) to authenticated;

drop policy if exists fade_invoices_read_by_role on public.fade_invoices;
create policy fade_invoices_read_by_role on public.fade_invoices
  for select to authenticated
  using (
    public.fade_current_role() in ('admin', 'sales_manager')
    or sales_id = public.fade_current_sales_id()
    or public.fade_sales_name_matches(coalesce(nullif(data ->> 'salesKpiOrder', ''), data ->> 'sales_kpi_order'), public.fade_current_sales_name())
    or public.fade_sales_name_matches(coalesce(nullif(data ->> 'salesKpiPembayaran', ''), data ->> 'sales_kpi_pembayaran'), public.fade_current_sales_name())
  );

drop policy if exists fade_stores_read_by_role on public.fade_stores;
create policy fade_stores_read_by_role on public.fade_stores
  for select to authenticated
  using (
    public.fade_current_role() in ('admin', 'sales_manager')
    or exists (
      select 1
      from public.fade_invoices as i
      where i.store_id = fade_stores.id
        and (
          i.sales_id = public.fade_current_sales_id()
          or public.fade_sales_name_matches(coalesce(nullif(i.data ->> 'salesKpiOrder', ''), i.data ->> 'sales_kpi_order'), public.fade_current_sales_name())
          or public.fade_sales_name_matches(coalesce(nullif(i.data ->> 'salesKpiPembayaran', ''), i.data ->> 'sales_kpi_pembayaran'), public.fade_current_sales_name())
        )
    )
  );

drop policy if exists fade_rewards_read_by_role on public.fade_rewards;
create policy fade_rewards_read_by_role on public.fade_rewards
  for select to authenticated
  using (
    public.fade_current_role() in ('admin', 'sales_manager')
    or exists (
      select 1
      from public.fade_invoices as i
      where i.store_id = fade_rewards.store_id
        and (
          i.sales_id = public.fade_current_sales_id()
          or public.fade_sales_name_matches(coalesce(nullif(i.data ->> 'salesKpiOrder', ''), i.data ->> 'sales_kpi_order'), public.fade_current_sales_name())
          or public.fade_sales_name_matches(coalesce(nullif(i.data ->> 'salesKpiPembayaran', ''), i.data ->> 'sales_kpi_pembayaran'), public.fade_current_sales_name())
        )
    )
  );

commit;

-- ================= 202612010001_fade_reward_invoice_scope.sql =================
begin;

-- A reward belongs to its referenced invoices, not every invoice at the same store.
drop policy if exists fade_rewards_read_by_role on public.fade_rewards;
create policy fade_rewards_read_by_role on public.fade_rewards
  for select to authenticated
  using (
    public.fade_current_role() in ('admin', 'sales_manager')
    or exists (
      select 1
      from public.fade_invoices as i
      where i.store_id = fade_rewards.store_id
        and (
          i.id = nullif(trim(fade_rewards.data ->> 'primaryInvoiceId'), '')
          or i.id = any(regexp_split_to_array(coalesce(fade_rewards.data ->> 'relatedInvoiceIds', ''), '[;,|[:space:]]+'))
        )
        and (
          i.sales_id = public.fade_current_sales_id()
          or public.fade_sales_name_matches(coalesce(nullif(i.data ->> 'salesKpiOrder', ''), i.data ->> 'sales_kpi_order'), public.fade_current_sales_name())
          or public.fade_sales_name_matches(coalesce(nullif(i.data ->> 'salesKpiPembayaran', ''), i.data ->> 'sales_kpi_pembayaran'), public.fade_current_sales_name())
        )
    )
  );

commit;

-- ================= 202612010002_fade_payment_ledger.sql =================
begin;

create table if not exists public.fade_payment_ledger (
  id text primary key,
  invoice_id text not null references public.fade_invoices (id) on delete cascade,
  payment_date date not null,
  amount numeric(14, 2) not null check (amount > 0),
  sales_id text not null references public.fade_sales (id),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists fade_payment_ledger_date_sales_idx
  on public.fade_payment_ledger (payment_date desc, sales_id);
create index if not exists fade_payment_ledger_invoice_idx
  on public.fade_payment_ledger (invoice_id, payment_date desc);

alter table public.fade_payment_ledger enable row level security;

create or replace function public.fade_sales_collected_invoice(invoice_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.fade_payment_ledger as p
    where p.invoice_id = invoice_key
      and p.sales_id = public.fade_current_sales_id()
  )
$$;

revoke all on function public.fade_sales_collected_invoice(text) from public, anon;
grant execute on function public.fade_sales_collected_invoice(text) to authenticated;

drop policy if exists fade_invoices_read_by_role on public.fade_invoices;
create policy fade_invoices_read_by_role on public.fade_invoices
  for select to authenticated
  using (
    public.fade_current_role() in ('admin', 'sales_manager')
    or sales_id = public.fade_current_sales_id()
    or public.fade_sales_name_matches(coalesce(nullif(data ->> 'salesKpiOrder', ''), data ->> 'sales_kpi_order'), public.fade_current_sales_name())
    or public.fade_sales_name_matches(coalesce(nullif(data ->> 'salesKpiPembayaran', ''), data ->> 'sales_kpi_pembayaran'), public.fade_current_sales_name())
    or public.fade_sales_collected_invoice(id)
  );

drop policy if exists fade_payment_ledger_read_by_role on public.fade_payment_ledger;
create policy fade_payment_ledger_read_by_role on public.fade_payment_ledger
  for select to authenticated
  using (
    public.fade_current_role() in ('admin', 'sales_manager')
    or sales_id = public.fade_current_sales_id()
    or exists (
      select 1 from public.fade_invoices as i
      where i.id = fade_payment_ledger.invoice_id
    )
  );

drop policy if exists fade_payment_ledger_admin_write on public.fade_payment_ledger;
create policy fade_payment_ledger_admin_write on public.fade_payment_ledger
  for all to authenticated
  using (public.fade_current_role() = 'admin')
  with check (public.fade_current_role() = 'admin');

revoke all on public.fade_payment_ledger from anon;
grant select, insert, update, delete on public.fade_payment_ledger to authenticated;

commit;

-- ================= 202612010003_fade_atomic_master_import.sql =================
begin;

create or replace function public.fade_import_master_dataset(payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  invoices_payload jsonb := payload -> 'invoices';
  rewards_payload jsonb := payload -> 'rewards';
  targets_payload jsonb := payload -> 'targets';
  payments_payload jsonb := payload -> 'payments';
  consignment_payload jsonb := payload -> 'consignment';
begin
  if public.fade_current_role() is distinct from 'admin' then
    raise exception 'Only Admin can import the master dataset';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('fade_import_master_dataset'));

  if jsonb_typeof(invoices_payload) is distinct from 'array' then
    raise exception 'Invoice payload must be an array';
  end if;
  if rewards_payload is not null and jsonb_typeof(rewards_payload) is distinct from 'array' then
    raise exception 'Reward payload must be an array or null';
  end if;
  if targets_payload is not null and jsonb_typeof(targets_payload) is distinct from 'array' then
    raise exception 'Target payload must be an array or null';
  end if;
  if payments_payload is not null and jsonb_typeof(payments_payload) is distinct from 'array' then
    raise exception 'Payment payload must be an array or null';
  end if;
  if consignment_payload is not null and jsonb_typeof(consignment_payload) is distinct from 'array' then
    raise exception 'Consignment payload must be an array or null';
  end if;

  if payments_payload is null and exists (select 1 from public.fade_payment_ledger) then
    raise exception 'Payment_Ledger payload is required because payment transactions already exist';
  end if;

  insert into public.fade_stores as existing_store (id, name, partner_type, account_status, data)
  select source.store_id, source.store_name, source.partner_type, source.account_status, source.data
  from (
    select distinct on (candidate.store_id)
      candidate.store_id, candidate.store_name, candidate.partner_type, candidate.account_status, candidate.data
    from (
      select
        invoice.store_id,
        invoice.store_name,
        nullif(invoice.data ->> 'jenisPartner', '') as partner_type,
        nullif(invoice.data ->> 'statusAkun', '') as account_status,
        coalesce(invoice.data, '{}'::jsonb) as data,
        1 as source_priority
      from jsonb_to_recordset(invoices_payload) as invoice(
        store_id text, store_name text, data jsonb
      )
      union all
      select
        reward.store_id,
        coalesce(nullif(reward.data ->> 'storeName', ''), nullif(reward.data ->> 'store_name', '')) as store_name,
        nullif(reward.data ->> 'jenisPartner', '') as partner_type,
        nullif(reward.data ->> 'statusAkun', '') as account_status,
        coalesce(reward.data, '{}'::jsonb) as data,
        0 as source_priority
      from jsonb_to_recordset(coalesce(rewards_payload, '[]'::jsonb)) as reward(
        store_id text, data jsonb
      )
    ) as candidate
    where nullif(candidate.store_id, '') is not null
      and nullif(candidate.store_name, '') is not null
    order by candidate.store_id, candidate.source_priority desc
  ) as source
  on conflict (id) do update set
    name = excluded.name,
    partner_type = coalesce(excluded.partner_type, existing_store.partner_type),
    account_status = coalesce(excluded.account_status, existing_store.account_status),
    data = case when excluded.data = '{}'::jsonb then existing_store.data else excluded.data end;

  if payments_payload is not null then
    delete from public.fade_payment_ledger where true;
  end if;
  if rewards_payload is not null then
    delete from public.fade_rewards where true;
  end if;
  if targets_payload is not null then
    delete from public.fade_targets where true;
  end if;
  if consignment_payload is not null then
    delete from public.fade_consignment_balances where true;
  end if;
  delete from public.fade_invoices where true;

  insert into public.fade_invoices (
    id, sales_id, store_id, store_name, invoice_date, invoice_total, paid_total, outstanding, data
  )
  select
    row_data.id, row_data.sales_id, row_data.store_id, row_data.store_name,
    row_data.invoice_date, coalesce(row_data.invoice_total, 0),
    coalesce(row_data.paid_total, 0), coalesce(row_data.outstanding, 0),
    coalesce(row_data.data, '{}'::jsonb)
  from jsonb_to_recordset(invoices_payload) as row_data(
    id text, sales_id text, store_id text, store_name text, invoice_date date,
    invoice_total numeric, paid_total numeric, outstanding numeric, data jsonb
  );

  if payments_payload is not null then
    insert into public.fade_payment_ledger (id, invoice_id, payment_date, amount, sales_id, data)
    select row_data.id, row_data.invoice_id, row_data.payment_date, row_data.amount,
      row_data.sales_id, coalesce(row_data.data, '{}'::jsonb)
    from jsonb_to_recordset(payments_payload) as row_data(
      id text, invoice_id text, payment_date date, amount numeric, sales_id text, data jsonb
    );
  end if;

  if rewards_payload is not null then
    insert into public.fade_rewards (id, store_id, period, data)
    select row_data.id, row_data.store_id, row_data.period,
      coalesce(row_data.data, '{}'::jsonb)
    from jsonb_to_recordset(rewards_payload) as row_data(
      id text, store_id text, period date, data jsonb
    );
  end if;

  if targets_payload is not null then
    insert into public.fade_targets (sales_id, period, target_qty, data)
    select row_data.sales_id, row_data.period, coalesce(row_data.target_qty, 0),
      coalesce(row_data.data, '{}'::jsonb)
    from jsonb_to_recordset(targets_payload) as row_data(
      sales_id text, period date, target_qty integer, data jsonb
    );
  end if;

  if consignment_payload is not null then
    insert into public.fade_consignment_balances (
      id, client_id, store_name, sales_id, sales_name, sku, product_name,
      category, qty_consigned, qty_paid, qty_returned, qty_remaining,
      remaining_value, physical_qty, stock_status, data, updated_at
    )
    select
      row_data.id, row_data.client_id, row_data.store_name, row_data.sales_id,
      coalesce(row_data.sales_name, ''), row_data.sku, coalesce(row_data.product_name, ''),
      coalesce(row_data.category, ''), coalesce(row_data.qty_consigned, 0),
      coalesce(row_data.qty_paid, 0), coalesce(row_data.qty_returned, 0),
      coalesce(row_data.qty_remaining, 0), coalesce(row_data.remaining_value, 0),
      row_data.physical_qty, coalesce(row_data.stock_status, ''),
      coalesce(row_data.data, '{}'::jsonb), now()
    from jsonb_to_recordset(consignment_payload) as row_data(
      id text, client_id text, store_name text, sales_id text, sales_name text,
      sku text, product_name text, category text, qty_consigned integer,
      qty_paid integer, qty_returned integer, qty_remaining integer,
      remaining_value numeric, physical_qty integer, stock_status text, data jsonb
    );
  end if;
end;
$$;

revoke all on function public.fade_import_master_dataset(jsonb) from public, anon;
grant execute on function public.fade_import_master_dataset(jsonb) to authenticated;

commit;

-- ================= 202612020001_fade_import_recovery.sql =================
begin;

create table if not exists public.fade_import_snapshots (
  upload_id text primary key,
  dataset jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users (id)
);

alter table public.fade_import_snapshots enable row level security;
revoke all on public.fade_import_snapshots from public, anon, authenticated;
update public.fade_upload_history set has_snapshot = false where has_snapshot = true;

create or replace function public.fade_import_master_dataset(payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  invoices_payload jsonb := payload -> 'invoices';
  rewards_payload jsonb := payload -> 'rewards';
  targets_payload jsonb := payload -> 'targets';
  payments_payload jsonb := payload -> 'payments';
  consignment_payload jsonb := payload -> 'consignment';
  sales_payload jsonb := payload -> 'sales';
  upload_key text := payload ->> 'upload_id';
  prior_dataset jsonb;
begin
  if public.fade_current_role() is distinct from 'admin' then
    raise exception 'Only Admin can import the master dataset';
  end if;
  if nullif(upload_key, '') is null then raise exception 'Upload ID is required for recovery snapshot'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('fade_import_master_dataset'));

  if jsonb_typeof(invoices_payload) is distinct from 'array' then raise exception 'Invoice payload must be an array'; end if;
  if rewards_payload is not null and jsonb_typeof(rewards_payload) is distinct from 'array' then raise exception 'Reward payload must be an array or null'; end if;
  if targets_payload is not null and jsonb_typeof(targets_payload) is distinct from 'array' then raise exception 'Target payload must be an array or null'; end if;
  if payments_payload is not null and jsonb_typeof(payments_payload) is distinct from 'array' then raise exception 'Payment payload must be an array or null'; end if;
  if consignment_payload is not null and jsonb_typeof(consignment_payload) is distinct from 'array' then raise exception 'Consignment payload must be an array or null'; end if;
  if sales_payload is not null and jsonb_typeof(sales_payload) is distinct from 'array' then raise exception 'Sales payload must be an array or null'; end if;
  if payments_payload is null and exists (select 1 from public.fade_payment_ledger) then
    raise exception 'Payment_Ledger payload is required because payment transactions already exist';
  end if;

  select jsonb_build_object(
    'invoices', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_invoices t), '[]'::jsonb),
    'rewards', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_rewards t), '[]'::jsonb),
    'targets', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_targets t), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_payment_ledger t), '[]'::jsonb),
    'consignment', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_consignment_balances t), '[]'::jsonb),
    'sales', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_sales t), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_stores t), '[]'::jsonb)
  ) into prior_dataset;

  update public.fade_upload_history set has_snapshot = false where has_snapshot = true;
  delete from public.fade_import_snapshots;
  insert into public.fade_import_snapshots (upload_id, dataset) values (upload_key, prior_dataset);

  if sales_payload is not null then
    insert into public.fade_sales (id, name, username, is_active, target_monthly, data)
    select r.id, r.name, r.username, coalesce(r.is_active, true), coalesce(r.target_monthly, 0), coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(sales_payload) as r(id text, name text, username text, is_active boolean, target_monthly integer, data jsonb)
    on conflict (id) do update set name = excluded.name, username = excluded.username,
      is_active = excluded.is_active, target_monthly = excluded.target_monthly, data = excluded.data;
  end if;

  insert into public.fade_stores as existing_store (id, name, partner_type, account_status, data)
  select source.store_id, source.store_name, source.partner_type, source.account_status, source.data
  from (
    select distinct on (candidate.store_id) candidate.store_id, candidate.store_name,
      candidate.partner_type, candidate.account_status, candidate.data
    from (
      select invoice.store_id, invoice.store_name,
        nullif(invoice.data ->> 'jenisPartner', '') as partner_type,
        nullif(invoice.data ->> 'statusAkun', '') as account_status,
        coalesce(invoice.data, '{}'::jsonb) as data, 1 as source_priority
      from jsonb_to_recordset(invoices_payload) as invoice(store_id text, store_name text, data jsonb)
      union all
      select reward.store_id,
        coalesce(nullif(reward.data ->> 'storeName', ''), nullif(reward.data ->> 'store_name', '')) as store_name,
        nullif(reward.data ->> 'jenisPartner', '') as partner_type,
        nullif(reward.data ->> 'statusAkun', '') as account_status,
        coalesce(reward.data, '{}'::jsonb) as data, 0 as source_priority
      from jsonb_to_recordset(coalesce(rewards_payload, '[]'::jsonb)) as reward(store_id text, data jsonb)
    ) candidate
    where nullif(candidate.store_id, '') is not null and nullif(candidate.store_name, '') is not null
    order by candidate.store_id, candidate.source_priority desc
  ) source
  on conflict (id) do update set name = excluded.name,
    partner_type = coalesce(excluded.partner_type, existing_store.partner_type),
    account_status = coalesce(excluded.account_status, existing_store.account_status),
    data = case when excluded.data = '{}'::jsonb then existing_store.data else excluded.data end;

  if payments_payload is not null then delete from public.fade_payment_ledger where true; end if;
  if rewards_payload is not null then delete from public.fade_rewards where true; end if;
  if targets_payload is not null then delete from public.fade_targets where true; end if;
  if consignment_payload is not null then delete from public.fade_consignment_balances where true; end if;
  delete from public.fade_invoices where true;

  insert into public.fade_invoices (id, sales_id, store_id, store_name, invoice_date, invoice_total, paid_total, outstanding, data)
  select r.id, r.sales_id, r.store_id, r.store_name, r.invoice_date, coalesce(r.invoice_total, 0),
    coalesce(r.paid_total, 0), coalesce(r.outstanding, 0), coalesce(r.data, '{}'::jsonb)
  from jsonb_to_recordset(invoices_payload) as r(id text, sales_id text, store_id text, store_name text,
    invoice_date date, invoice_total numeric, paid_total numeric, outstanding numeric, data jsonb);

  if payments_payload is not null then
    insert into public.fade_payment_ledger (id, invoice_id, payment_date, amount, sales_id, data)
    select r.id, r.invoice_id, r.payment_date, r.amount, r.sales_id, coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(payments_payload) as r(id text, invoice_id text, payment_date date, amount numeric, sales_id text, data jsonb);
  end if;
  if rewards_payload is not null then
    insert into public.fade_rewards (id, store_id, period, data)
    select r.id, r.store_id, r.period, coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(rewards_payload) as r(id text, store_id text, period date, data jsonb);
  end if;
  if targets_payload is not null then
    insert into public.fade_targets (sales_id, period, target_qty, data)
    select r.sales_id, r.period, coalesce(r.target_qty, 0), coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(targets_payload) as r(sales_id text, period date, target_qty integer, data jsonb);
  end if;
  if consignment_payload is not null then
    insert into public.fade_consignment_balances (id, client_id, store_name, sales_id, sales_name, sku, product_name,
      category, qty_consigned, qty_paid, qty_returned, qty_remaining, remaining_value, physical_qty, stock_status, data, updated_at)
    select r.id, r.client_id, r.store_name, r.sales_id, coalesce(r.sales_name, ''), r.sku, coalesce(r.product_name, ''),
      coalesce(r.category, ''), coalesce(r.qty_consigned, 0), coalesce(r.qty_paid, 0), coalesce(r.qty_returned, 0),
      coalesce(r.qty_remaining, 0), coalesce(r.remaining_value, 0), r.physical_qty, coalesce(r.stock_status, ''),
      coalesce(r.data, '{}'::jsonb), now()
    from jsonb_to_recordset(consignment_payload) as r(id text, client_id text, store_name text, sales_id text, sales_name text,
      sku text, product_name text, category text, qty_consigned integer, qty_paid integer, qty_returned integer,
      qty_remaining integer, remaining_value numeric, physical_qty integer, stock_status text, data jsonb);
  end if;
end;
$$;

create or replace function public.fade_restore_master_snapshot(upload_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare snapshot_data jsonb;
begin
  if public.fade_current_role() is distinct from 'admin' then raise exception 'Only Admin can restore a master snapshot'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('fade_import_master_dataset'));
  select dataset into snapshot_data from public.fade_import_snapshots where upload_id = upload_key for update;
  if snapshot_data is null then raise exception 'Recovery snapshot not found'; end if;

  delete from public.fade_payment_ledger where true;
  delete from public.fade_rewards where true;
  delete from public.fade_targets where true;
  delete from public.fade_consignment_balances where true;
  delete from public.fade_invoices where true;
  delete from public.fade_stores where true;
  delete from public.fade_sales where true;

  insert into public.fade_sales (id, name, username, is_active, target_monthly, data)
  select r.id, r.name, r.username, r.is_active, r.target_monthly, r.data
  from jsonb_to_recordset(snapshot_data -> 'sales') as r(id text, name text, username text, is_active boolean, target_monthly integer, data jsonb);
  insert into public.fade_stores (id, name, partner_type, account_status, data)
  select r.id, r.name, r.partner_type, r.account_status, r.data
  from jsonb_to_recordset(snapshot_data -> 'stores') as r(id text, name text, partner_type text, account_status text, data jsonb);
  insert into public.fade_invoices (id, sales_id, store_id, store_name, invoice_date, invoice_total, paid_total, outstanding, data)
  select r.id, r.sales_id, r.store_id, r.store_name, r.invoice_date, r.invoice_total, r.paid_total, r.outstanding, r.data
  from jsonb_to_recordset(snapshot_data -> 'invoices') as r(id text, sales_id text, store_id text, store_name text,
    invoice_date date, invoice_total numeric, paid_total numeric, outstanding numeric, data jsonb);
  insert into public.fade_targets (sales_id, period, target_qty, data)
  select r.sales_id, r.period, r.target_qty, r.data
  from jsonb_to_recordset(snapshot_data -> 'targets') as r(sales_id text, period date, target_qty integer, data jsonb);
  insert into public.fade_rewards (id, store_id, period, data)
  select r.id, r.store_id, r.period, r.data
  from jsonb_to_recordset(snapshot_data -> 'rewards') as r(id text, store_id text, period date, data jsonb);
  insert into public.fade_payment_ledger (id, invoice_id, payment_date, amount, sales_id, data)
  select r.id, r.invoice_id, r.payment_date, r.amount, r.sales_id, r.data
  from jsonb_to_recordset(snapshot_data -> 'payments') as r(id text, invoice_id text, payment_date date, amount numeric, sales_id text, data jsonb);
  insert into public.fade_consignment_balances (id, client_id, store_name, sales_id, sales_name, sku, product_name,
    category, qty_consigned, qty_paid, qty_returned, qty_remaining, remaining_value, physical_qty, stock_status, data, updated_at)
  select r.id, r.client_id, r.store_name, r.sales_id, r.sales_name, r.sku, r.product_name, r.category,
    r.qty_consigned, r.qty_paid, r.qty_returned, r.qty_remaining, r.remaining_value, r.physical_qty, r.stock_status, r.data, r.updated_at
  from jsonb_to_recordset(snapshot_data -> 'consignment') as r(id text, client_id text, store_name text, sales_id text, sales_name text,
    sku text, product_name text, category text, qty_consigned integer, qty_paid integer, qty_returned integer,
    qty_remaining integer, remaining_value numeric, physical_qty integer, stock_status text, data jsonb, updated_at timestamptz);
  delete from public.fade_import_snapshots where upload_id = upload_key;
  update public.fade_upload_history
    set status = 'RolledBack', has_snapshot = false,
        notes = concat_ws(' · ', nullif(notes, ''), 'Data dipulihkan ke snapshot sebelumnya')
    where id = upload_key;
end;
$$;

revoke all on function public.fade_import_master_dataset(jsonb) from public, anon;
grant execute on function public.fade_import_master_dataset(jsonb) to authenticated;
revoke all on function public.fade_restore_master_snapshot(text) from public, anon;
grant execute on function public.fade_restore_master_snapshot(text) to authenticated;

create or replace function public.fade_recovery_ready()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'admin'
$$;
revoke all on function public.fade_recovery_ready() from public, anon;
grant execute on function public.fade_recovery_ready() to authenticated;

commit;

-- ================= 202612020002_fade_master_upsert.sql =================
begin;

create or replace function public.fade_import_master_dataset(payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  invoices_payload jsonb := payload -> 'invoices';
  rewards_payload jsonb := payload -> 'rewards';
  targets_payload jsonb := payload -> 'targets';
  payments_payload jsonb := payload -> 'payments';
  consignment_payload jsonb := payload -> 'consignment';
  sales_payload jsonb := payload -> 'sales';
  upload_key text := payload ->> 'upload_id';
  prior_dataset jsonb;
begin
  if public.fade_current_role() is distinct from 'admin' then
    raise exception 'Only Admin can import the master dataset';
  end if;
  if nullif(upload_key, '') is null then raise exception 'Upload ID is required for recovery snapshot'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('fade_import_master_dataset'));

  if jsonb_typeof(invoices_payload) is distinct from 'array' then raise exception 'Invoice payload must be an array'; end if;
  if rewards_payload is not null and jsonb_typeof(rewards_payload) is distinct from 'array' then raise exception 'Reward payload must be an array or null'; end if;
  if targets_payload is not null and jsonb_typeof(targets_payload) is distinct from 'array' then raise exception 'Target payload must be an array or null'; end if;
  if payments_payload is not null and jsonb_typeof(payments_payload) is distinct from 'array' then raise exception 'Payment payload must be an array or null'; end if;
  if consignment_payload is not null and jsonb_typeof(consignment_payload) is distinct from 'array' then raise exception 'Consignment payload must be an array or null'; end if;
  if sales_payload is not null and jsonb_typeof(sales_payload) is distinct from 'array' then raise exception 'Sales payload must be an array or null'; end if;

  select jsonb_build_object(
    'invoices', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_invoices t), '[]'::jsonb),
    'rewards', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_rewards t), '[]'::jsonb),
    'targets', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_targets t), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_payment_ledger t), '[]'::jsonb),
    'consignment', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_consignment_balances t), '[]'::jsonb),
    'sales', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_sales t), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_stores t), '[]'::jsonb)
  ) into prior_dataset;

  update public.fade_upload_history set has_snapshot = false where has_snapshot = true;
  delete from public.fade_import_snapshots;
  insert into public.fade_import_snapshots (upload_id, dataset) values (upload_key, prior_dataset);

  if sales_payload is not null then
    insert into public.fade_sales (id, name, username, is_active, target_monthly, data)
    select r.id, r.name, r.username, coalesce(r.is_active, true), coalesce(r.target_monthly, 0), coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(sales_payload) as r(id text, name text, username text, is_active boolean, target_monthly integer, data jsonb)
    on conflict (id) do update set name = excluded.name, username = excluded.username,
      is_active = excluded.is_active, target_monthly = excluded.target_monthly, data = excluded.data;
  end if;

  insert into public.fade_stores as existing_store (id, name, partner_type, account_status, data)
  select source.store_id, source.store_name, source.partner_type, source.account_status, source.data
  from (
    select distinct on (candidate.store_id) candidate.store_id, candidate.store_name,
      candidate.partner_type, candidate.account_status, candidate.data
    from (
      select invoice.store_id, invoice.store_name,
        nullif(invoice.data ->> 'jenisPartner', '') as partner_type,
        nullif(invoice.data ->> 'statusAkun', '') as account_status,
        coalesce(invoice.data, '{}'::jsonb) as data, 1 as source_priority
      from jsonb_to_recordset(invoices_payload) as invoice(store_id text, store_name text, data jsonb)
      union all
      select reward.store_id,
        coalesce(nullif(reward.data ->> 'storeName', ''), nullif(reward.data ->> 'store_name', '')) as store_name,
        nullif(reward.data ->> 'jenisPartner', '') as partner_type,
        nullif(reward.data ->> 'statusAkun', '') as account_status,
        coalesce(reward.data, '{}'::jsonb) as data, 0 as source_priority
      from jsonb_to_recordset(coalesce(rewards_payload, '[]'::jsonb)) as reward(store_id text, data jsonb)
    ) candidate
    where nullif(candidate.store_id, '') is not null and nullif(candidate.store_name, '') is not null
    order by candidate.store_id, candidate.source_priority desc
  ) source
  on conflict (id) do update set name = excluded.name,
    partner_type = coalesce(excluded.partner_type, existing_store.partner_type),
    account_status = coalesce(excluded.account_status, existing_store.account_status),
    data = case when excluded.data = '{}'::jsonb then existing_store.data else excluded.data end;


  insert into public.fade_invoices as existing_invoice (id, sales_id, store_id, store_name, invoice_date, invoice_total, paid_total, outstanding, data)
  select r.id, r.sales_id, r.store_id, r.store_name, r.invoice_date, coalesce(r.invoice_total, 0),
    coalesce(r.paid_total, 0), coalesce(r.outstanding, 0), coalesce(r.data, '{}'::jsonb)
  from jsonb_to_recordset(invoices_payload) as r(id text, sales_id text, store_id text, store_name text,
    invoice_date date, invoice_total numeric, paid_total numeric, outstanding numeric, data jsonb)
  on conflict (id) do update set sales_id = excluded.sales_id, store_id = excluded.store_id,
    store_name = excluded.store_name, invoice_date = excluded.invoice_date,
    invoice_total = excluded.invoice_total, paid_total = excluded.paid_total,
    outstanding = excluded.outstanding, data = excluded.data, updated_at = now();

  if payments_payload is not null then
    insert into public.fade_payment_ledger as existing_payment (id, invoice_id, payment_date, amount, sales_id, data)
    select r.id, r.invoice_id, r.payment_date, r.amount, r.sales_id, coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(payments_payload) as r(id text, invoice_id text, payment_date date, amount numeric, sales_id text, data jsonb)
    on conflict (id) do update set invoice_id = excluded.invoice_id, payment_date = excluded.payment_date,
      amount = excluded.amount, sales_id = excluded.sales_id, data = excluded.data;
  end if;
  if rewards_payload is not null then
    insert into public.fade_rewards as existing_reward (id, store_id, period, data)
    select r.id, r.store_id, r.period, coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(rewards_payload) as r(id text, store_id text, period date, data jsonb)
    on conflict (id) do update set store_id = excluded.store_id, period = excluded.period, data = excluded.data;
  end if;
  if targets_payload is not null then
    insert into public.fade_targets as existing_target (sales_id, period, target_qty, data)
    select r.sales_id, r.period, coalesce(r.target_qty, 0), coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(targets_payload) as r(sales_id text, period date, target_qty integer, data jsonb)
    on conflict (sales_id, period) do update set
      target_qty = case when coalesce(excluded.data ->> 'targetSet', 'true') = 'false'
        then existing_target.target_qty else excluded.target_qty end,
      data = excluded.data;
  end if;
  if consignment_payload is not null then
    insert into public.fade_consignment_balances as existing_balance (id, client_id, store_name, sales_id, sales_name, sku, product_name,
      category, qty_consigned, qty_paid, qty_returned, qty_remaining, remaining_value, physical_qty, stock_status, data, updated_at)
    select r.id, r.client_id, r.store_name, r.sales_id, coalesce(r.sales_name, ''), r.sku, coalesce(r.product_name, ''),
      coalesce(r.category, ''), coalesce(r.qty_consigned, 0), coalesce(r.qty_paid, 0), coalesce(r.qty_returned, 0),
      coalesce(r.qty_remaining, 0), coalesce(r.remaining_value, 0), r.physical_qty, coalesce(r.stock_status, ''),
      coalesce(r.data, '{}'::jsonb), now()
    from jsonb_to_recordset(consignment_payload) as r(id text, client_id text, store_name text, sales_id text, sales_name text,
      sku text, product_name text, category text, qty_consigned integer, qty_paid integer, qty_returned integer,
      qty_remaining integer, remaining_value numeric, physical_qty integer, stock_status text, data jsonb)
    on conflict (id) do update set client_id = excluded.client_id, store_name = excluded.store_name,
      sales_id = excluded.sales_id, sales_name = excluded.sales_name, sku = excluded.sku,
      product_name = excluded.product_name, category = excluded.category, qty_consigned = excluded.qty_consigned,
      qty_paid = excluded.qty_paid, qty_returned = excluded.qty_returned, qty_remaining = excluded.qty_remaining,
      remaining_value = excluded.remaining_value, physical_qty = excluded.physical_qty, stock_status = excluded.stock_status,
      data = excluded.data, updated_at = now();
  end if;
end;
$$;


commit;

-- ================= 202612020003_fade_master_upsert_snapshot_guard.sql =================
begin;

do $migration$
declare
  definition text;
begin
  select pg_get_functiondef('public.fade_import_master_dataset(jsonb)'::regprocedure)
    into definition;

  definition := replace(
    definition,
    'delete from public.fade_import_snapshots;',
    'delete from public.fade_import_snapshots where upload_id is not null;'
  );

  if position('select r.id, r.name, r.username' in definition) = 0 then
    raise exception 'Expected Sales import statement not found';
  end if;

  execute replace(
    definition,
    'select r.id, r.name, r.username',
    'select r.id, case when r.id = ''SLS-ROL'' then ''Ronald'' else r.name end, r.username'
  );
end;
$migration$;

update public.fade_sales
set name = 'Ronald'
where id = 'SLS-ROL' and name = 'Roland';

commit;

-- ================= 202612020004_fade_master_upsert_deduplicate_payload.sql =================
begin;

create or replace function public.fade_import_master_dataset(payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  invoices_payload jsonb := payload -> 'invoices';
  rewards_payload jsonb := payload -> 'rewards';
  targets_payload jsonb := payload -> 'targets';
  payments_payload jsonb := payload -> 'payments';
  consignment_payload jsonb := payload -> 'consignment';
  sales_payload jsonb := payload -> 'sales';
  upload_key text := payload ->> 'upload_id';
  prior_dataset jsonb;
begin
  if public.fade_current_role() is distinct from 'admin' then
    raise exception 'Only Admin can import the master dataset';
  end if;
  if nullif(upload_key, '') is null then raise exception 'Upload ID is required for recovery snapshot'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('fade_import_master_dataset'));

  if jsonb_typeof(invoices_payload) is distinct from 'array' then raise exception 'Invoice payload must be an array'; end if;
  if rewards_payload is not null and jsonb_typeof(rewards_payload) is distinct from 'array' then raise exception 'Reward payload must be an array or null'; end if;
  if targets_payload is not null and jsonb_typeof(targets_payload) is distinct from 'array' then raise exception 'Target payload must be an array or null'; end if;
  if payments_payload is not null and jsonb_typeof(payments_payload) is distinct from 'array' then raise exception 'Payment payload must be an array or null'; end if;
  if consignment_payload is not null and jsonb_typeof(consignment_payload) is distinct from 'array' then raise exception 'Consignment payload must be an array or null'; end if;
  if sales_payload is not null and jsonb_typeof(sales_payload) is distinct from 'array' then raise exception 'Sales payload must be an array or null'; end if;
  if exists (select 1 from jsonb_to_recordset(invoices_payload) as r(id text) where nullif(btrim(r.id), '') is null) then raise exception 'Invoice_Collection contains an empty Invoice_ID'; end if;
  if exists (select 1 from jsonb_to_recordset(invoices_payload) as r(id text) group by btrim(r.id) having count(*) > 1) then raise exception 'Invoice_Collection contains a duplicate Invoice_ID'; end if;
  if rewards_payload is not null and exists (select 1 from jsonb_to_recordset(rewards_payload) as r(id text) where nullif(btrim(r.id), '') is null) then raise exception 'Client_Reward_Tracking contains an empty Reward_ID'; end if;
  if rewards_payload is not null and exists (select 1 from jsonb_to_recordset(rewards_payload) as r(id text) group by btrim(r.id) having count(*) > 1) then raise exception 'Client_Reward_Tracking contains a duplicate Reward_ID'; end if;
  if payments_payload is not null and exists (select 1 from jsonb_to_recordset(payments_payload) as r(id text) where nullif(btrim(r.id), '') is null) then raise exception 'Payment_Ledger contains an empty Payment_ID'; end if;
  if payments_payload is not null and exists (select 1 from jsonb_to_recordset(payments_payload) as r(id text) group by btrim(r.id) having count(*) > 1) then raise exception 'Payment_Ledger contains a duplicate Payment_ID; verify source transactions before import'; end if;

  select jsonb_build_object(
    'invoices', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_invoices t), '[]'::jsonb),
    'rewards', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_rewards t), '[]'::jsonb),
    'targets', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_targets t), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_payment_ledger t), '[]'::jsonb),
    'consignment', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_consignment_balances t), '[]'::jsonb),
    'sales', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_sales t), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_stores t), '[]'::jsonb)
  ) into prior_dataset;

  update public.fade_upload_history set has_snapshot = false where has_snapshot = true;
  delete from public.fade_import_snapshots where upload_id is not null;
  insert into public.fade_import_snapshots (upload_id, dataset) values (upload_key, prior_dataset);

  if sales_payload is not null then
    insert into public.fade_sales (id, name, username, is_active, target_monthly, data)
    select r.id, case when r.id = 'SLS-ROL' then 'Ronald' else r.name end, r.username, coalesce(r.is_active, true), coalesce(r.target_monthly, 0), coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(sales_payload) as r(id text, name text, username text, is_active boolean, target_monthly integer, data jsonb)
    on conflict (id) do update set name = excluded.name, username = excluded.username,
      is_active = excluded.is_active, target_monthly = excluded.target_monthly, data = excluded.data;
  end if;

  insert into public.fade_stores as existing_store (id, name, partner_type, account_status, data)
  select source.store_id, source.store_name, source.partner_type, source.account_status, source.data
  from (
    select distinct on (candidate.store_id) candidate.store_id, candidate.store_name,
      candidate.partner_type, candidate.account_status, candidate.data
    from (
      select invoice.store_id, invoice.store_name,
        nullif(invoice.data ->> 'jenisPartner', '') as partner_type,
        nullif(invoice.data ->> 'statusAkun', '') as account_status,
        coalesce(invoice.data, '{}'::jsonb) as data, 1 as source_priority
      from jsonb_to_recordset(invoices_payload) as invoice(store_id text, store_name text, data jsonb)
      union all
      select reward.store_id,
        coalesce(nullif(reward.data ->> 'storeName', ''), nullif(reward.data ->> 'store_name', '')) as store_name,
        nullif(reward.data ->> 'jenisPartner', '') as partner_type,
        nullif(reward.data ->> 'statusAkun', '') as account_status,
        coalesce(reward.data, '{}'::jsonb) as data, 0 as source_priority
      from jsonb_to_recordset(coalesce(rewards_payload, '[]'::jsonb)) as reward(store_id text, data jsonb)
    ) candidate
    where nullif(candidate.store_id, '') is not null and nullif(candidate.store_name, '') is not null
    order by candidate.store_id, candidate.source_priority desc
  ) source
  on conflict (id) do update set name = excluded.name,
    partner_type = coalesce(excluded.partner_type, existing_store.partner_type),
    account_status = coalesce(excluded.account_status, existing_store.account_status),
    data = case when excluded.data = '{}'::jsonb then existing_store.data else excluded.data end;


  insert into public.fade_invoices as existing_invoice (id, sales_id, store_id, store_name, invoice_date, invoice_total, paid_total, outstanding, data)
  select btrim(r.id), r.sales_id, r.store_id, r.store_name, r.invoice_date, coalesce(r.invoice_total, 0),
    coalesce(r.paid_total, 0), coalesce(r.outstanding, 0), coalesce(r.data, '{}'::jsonb)
  from jsonb_to_recordset(invoices_payload) as r(id text, sales_id text, store_id text, store_name text,
    invoice_date date, invoice_total numeric, paid_total numeric, outstanding numeric, data jsonb)
  on conflict (id) do update set sales_id = excluded.sales_id, store_id = excluded.store_id,
    store_name = excluded.store_name, invoice_date = excluded.invoice_date,
    invoice_total = excluded.invoice_total, paid_total = excluded.paid_total,
    outstanding = excluded.outstanding, data = excluded.data, updated_at = now();

  if payments_payload is not null then
    insert into public.fade_payment_ledger as existing_payment (id, invoice_id, payment_date, amount, sales_id, data)
    select btrim(r.id), btrim(r.invoice_id), r.payment_date, r.amount, r.sales_id, coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(payments_payload) as r(id text, invoice_id text, payment_date date, amount numeric, sales_id text, data jsonb)
    on conflict (id) do update set invoice_id = excluded.invoice_id, payment_date = excluded.payment_date,
      amount = excluded.amount, sales_id = excluded.sales_id, data = excluded.data;
  end if;
  if rewards_payload is not null then
    insert into public.fade_rewards as existing_reward (id, store_id, period, data)
    select btrim(r.id), r.store_id, r.period, coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(rewards_payload) as r(id text, store_id text, period date, data jsonb)
    on conflict (id) do update set store_id = excluded.store_id, period = excluded.period, data = excluded.data;
  end if;
  if targets_payload is not null then
    insert into public.fade_targets as existing_target (sales_id, period, target_qty, data)
    select r.sales_id, r.period, coalesce(r.target_qty, 0), coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(targets_payload) as r(sales_id text, period date, target_qty integer, data jsonb)
    on conflict (sales_id, period) do update set
      target_qty = case when coalesce(excluded.data ->> 'targetSet', 'true') = 'false'
        then existing_target.target_qty else excluded.target_qty end,
      data = excluded.data;
  end if;
  if consignment_payload is not null then
    insert into public.fade_consignment_balances as existing_balance (id, client_id, store_name, sales_id, sales_name, sku, product_name,
      category, qty_consigned, qty_paid, qty_returned, qty_remaining, remaining_value, physical_qty, stock_status, data, updated_at)
    select r.id, r.client_id, r.store_name, r.sales_id, coalesce(r.sales_name, ''), r.sku, coalesce(r.product_name, ''),
      coalesce(r.category, ''), coalesce(r.qty_consigned, 0), coalesce(r.qty_paid, 0), coalesce(r.qty_returned, 0),
      coalesce(r.qty_remaining, 0), coalesce(r.remaining_value, 0), r.physical_qty, coalesce(r.stock_status, ''),
      coalesce(r.data, '{}'::jsonb), now()
    from jsonb_to_recordset(consignment_payload) as r(id text, client_id text, store_name text, sales_id text, sales_name text,
      sku text, product_name text, category text, qty_consigned integer, qty_paid integer, qty_returned integer,
      qty_remaining integer, remaining_value numeric, physical_qty integer, stock_status text, data jsonb)
    on conflict (id) do update set client_id = excluded.client_id, store_name = excluded.store_name,
      sales_id = excluded.sales_id, sales_name = excluded.sales_name, sku = excluded.sku,
      product_name = excluded.product_name, category = excluded.category, qty_consigned = excluded.qty_consigned,
      qty_paid = excluded.qty_paid, qty_returned = excluded.qty_returned, qty_remaining = excluded.qty_remaining,
      remaining_value = excluded.remaining_value, physical_qty = excluded.physical_qty, stock_status = excluded.stock_status,
      data = excluded.data, updated_at = now();
  end if;
end;
$$;


commit;

-- ================= 202612030005_preserve_invoice_amounts_on_null_upsert.sql =================
begin;

create or replace function public.fade_import_master_dataset(payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  invoices_payload jsonb := payload -> 'invoices';
  rewards_payload jsonb := payload -> 'rewards';
  targets_payload jsonb := payload -> 'targets';
  payments_payload jsonb := payload -> 'payments';
  consignment_payload jsonb := payload -> 'consignment';
  sales_payload jsonb := payload -> 'sales';
  upload_key text := payload ->> 'upload_id';
  prior_dataset jsonb;
begin
  if public.fade_current_role() is distinct from 'admin' then
    raise exception 'Only Admin can import the master dataset';
  end if;
  if nullif(upload_key, '') is null then raise exception 'Upload ID is required for recovery snapshot'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('fade_import_master_dataset'));

  if jsonb_typeof(invoices_payload) is distinct from 'array' then raise exception 'Invoice payload must be an array'; end if;
  if rewards_payload is not null and jsonb_typeof(rewards_payload) is distinct from 'array' then raise exception 'Reward payload must be an array or null'; end if;
  if targets_payload is not null and jsonb_typeof(targets_payload) is distinct from 'array' then raise exception 'Target payload must be an array or null'; end if;
  if payments_payload is not null and jsonb_typeof(payments_payload) is distinct from 'array' then raise exception 'Payment payload must be an array or null'; end if;
  if consignment_payload is not null and jsonb_typeof(consignment_payload) is distinct from 'array' then raise exception 'Consignment payload must be an array or null'; end if;
  if sales_payload is not null and jsonb_typeof(sales_payload) is distinct from 'array' then raise exception 'Sales payload must be an array or null'; end if;
  if exists (select 1 from jsonb_to_recordset(invoices_payload) as r(id text) where nullif(btrim(r.id), '') is null) then raise exception 'Invoice_Collection contains an empty Invoice_ID'; end if;
  if exists (select 1 from jsonb_to_recordset(invoices_payload) as r(id text) group by btrim(r.id) having count(*) > 1) then raise exception 'Invoice_Collection contains a duplicate Invoice_ID'; end if;
  if rewards_payload is not null and exists (select 1 from jsonb_to_recordset(rewards_payload) as r(id text) where nullif(btrim(r.id), '') is null) then raise exception 'Client_Reward_Tracking contains an empty Reward_ID'; end if;
  if rewards_payload is not null and exists (select 1 from jsonb_to_recordset(rewards_payload) as r(id text) group by btrim(r.id) having count(*) > 1) then raise exception 'Client_Reward_Tracking contains a duplicate Reward_ID'; end if;
  if payments_payload is not null and exists (select 1 from jsonb_to_recordset(payments_payload) as r(id text) where nullif(btrim(r.id), '') is null) then raise exception 'Payment_Ledger contains an empty Payment_ID'; end if;
  if payments_payload is not null and exists (select 1 from jsonb_to_recordset(payments_payload) as r(id text) group by btrim(r.id) having count(*) > 1) then raise exception 'Payment_Ledger contains a duplicate Payment_ID; verify source transactions before import'; end if;

  select jsonb_build_object(
    'invoices', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_invoices t), '[]'::jsonb),
    'rewards', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_rewards t), '[]'::jsonb),
    'targets', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_targets t), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_payment_ledger t), '[]'::jsonb),
    'consignment', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_consignment_balances t), '[]'::jsonb),
    'sales', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_sales t), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(to_jsonb(t)) from public.fade_stores t), '[]'::jsonb)
  ) into prior_dataset;

  update public.fade_upload_history set has_snapshot = false where has_snapshot = true;
  delete from public.fade_import_snapshots where upload_id is not null;
  insert into public.fade_import_snapshots (upload_id, dataset) values (upload_key, prior_dataset);

  if sales_payload is not null then
    insert into public.fade_sales (id, name, username, is_active, target_monthly, data)
    select r.id, case when r.id = 'SLS-ROL' then 'Ronald' else r.name end, r.username, coalesce(r.is_active, true), coalesce(r.target_monthly, 0), coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(sales_payload) as r(id text, name text, username text, is_active boolean, target_monthly integer, data jsonb)
    on conflict (id) do update set name = excluded.name, username = excluded.username,
      is_active = excluded.is_active, target_monthly = excluded.target_monthly, data = excluded.data;
  end if;

  insert into public.fade_stores as existing_store (id, name, partner_type, account_status, data)
  select source.store_id, source.store_name, source.partner_type, source.account_status, source.data
  from (
    select distinct on (candidate.store_id) candidate.store_id, candidate.store_name,
      candidate.partner_type, candidate.account_status, candidate.data
    from (
      select invoice.store_id, invoice.store_name,
        nullif(invoice.data ->> 'jenisPartner', '') as partner_type,
        nullif(invoice.data ->> 'statusAkun', '') as account_status,
        coalesce(invoice.data, '{}'::jsonb) as data, 1 as source_priority
      from jsonb_to_recordset(invoices_payload) as invoice(store_id text, store_name text, data jsonb)
      union all
      select reward.store_id,
        coalesce(nullif(reward.data ->> 'storeName', ''), nullif(reward.data ->> 'store_name', '')) as store_name,
        nullif(reward.data ->> 'jenisPartner', '') as partner_type,
        nullif(reward.data ->> 'statusAkun', '') as account_status,
        coalesce(reward.data, '{}'::jsonb) as data, 0 as source_priority
      from jsonb_to_recordset(coalesce(rewards_payload, '[]'::jsonb)) as reward(store_id text, data jsonb)
    ) candidate
    where nullif(candidate.store_id, '') is not null and nullif(candidate.store_name, '') is not null
    order by candidate.store_id, candidate.source_priority desc
  ) source
  on conflict (id) do update set name = excluded.name,
    partner_type = coalesce(excluded.partner_type, existing_store.partner_type),
    account_status = coalesce(excluded.account_status, existing_store.account_status),
    data = case when excluded.data = '{}'::jsonb then existing_store.data else excluded.data end;


  update public.fade_invoices as existing_invoice
  set sales_id = r.sales_id, store_id = r.store_id, store_name = r.store_name,
    invoice_date = r.invoice_date,
    invoice_total = coalesce(nullif(btrim(r.invoice_total), '')::numeric, existing_invoice.invoice_total),
    paid_total = coalesce(nullif(btrim(r.paid_total), '')::numeric, existing_invoice.paid_total),
    outstanding = coalesce(nullif(btrim(r.outstanding), '')::numeric, existing_invoice.outstanding),
    data = coalesce(r.data, '{}'::jsonb), updated_at = now()
  from jsonb_to_recordset(invoices_payload) as r(id text, sales_id text, store_id text, store_name text,
    invoice_date date, invoice_total text, paid_total text, outstanding text, data jsonb)
  where existing_invoice.id = btrim(r.id);

  insert into public.fade_invoices (id, sales_id, store_id, store_name, invoice_date, invoice_total, paid_total, outstanding, data)
  select btrim(r.id), r.sales_id, r.store_id, r.store_name, r.invoice_date,
    coalesce(nullif(btrim(r.invoice_total), '')::numeric, 0),
    coalesce(nullif(btrim(r.paid_total), '')::numeric, 0),
    coalesce(nullif(btrim(r.outstanding), '')::numeric, 0), coalesce(r.data, '{}'::jsonb)
  from jsonb_to_recordset(invoices_payload) as r(id text, sales_id text, store_id text, store_name text,
    invoice_date date, invoice_total text, paid_total text, outstanding text, data jsonb)
  where not exists (
    select 1 from public.fade_invoices existing_invoice where existing_invoice.id = btrim(r.id)
  )
  on conflict (id) do nothing;

  if payments_payload is not null then
    insert into public.fade_payment_ledger as existing_payment (id, invoice_id, payment_date, amount, sales_id, data)
    select btrim(r.id), btrim(r.invoice_id), r.payment_date, r.amount, r.sales_id, coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(payments_payload) as r(id text, invoice_id text, payment_date date, amount numeric, sales_id text, data jsonb)
    on conflict (id) do update set invoice_id = excluded.invoice_id, payment_date = excluded.payment_date,
      amount = excluded.amount, sales_id = excluded.sales_id, data = excluded.data;
  end if;
  if rewards_payload is not null then
    insert into public.fade_rewards as existing_reward (id, store_id, period, data)
    select btrim(r.id), r.store_id, r.period, coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(rewards_payload) as r(id text, store_id text, period date, data jsonb)
    on conflict (id) do update set store_id = excluded.store_id, period = excluded.period, data = excluded.data;
  end if;
  if targets_payload is not null then
    insert into public.fade_targets as existing_target (sales_id, period, target_qty, data)
    select r.sales_id, r.period, coalesce(r.target_qty, 0), coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(targets_payload) as r(sales_id text, period date, target_qty integer, data jsonb)
    on conflict (sales_id, period) do update set
      target_qty = case when coalesce(excluded.data ->> 'targetSet', 'true') = 'false'
        then existing_target.target_qty else excluded.target_qty end,
      data = excluded.data;
  end if;
  if consignment_payload is not null then
    insert into public.fade_consignment_balances as existing_balance (id, client_id, store_name, sales_id, sales_name, sku, product_name,
      category, qty_consigned, qty_paid, qty_returned, qty_remaining, remaining_value, physical_qty, stock_status, data, updated_at)
    select r.id, r.client_id, r.store_name, r.sales_id, coalesce(r.sales_name, ''), r.sku, coalesce(r.product_name, ''),
      coalesce(r.category, ''), coalesce(r.qty_consigned, 0), coalesce(r.qty_paid, 0), coalesce(r.qty_returned, 0),
      coalesce(r.qty_remaining, 0), coalesce(r.remaining_value, 0), r.physical_qty, coalesce(r.stock_status, ''),
      coalesce(r.data, '{}'::jsonb), now()
    from jsonb_to_recordset(consignment_payload) as r(id text, client_id text, store_name text, sales_id text, sales_name text,
      sku text, product_name text, category text, qty_consigned integer, qty_paid integer, qty_returned integer,
      qty_remaining integer, remaining_value numeric, physical_qty integer, stock_status text, data jsonb)
    on conflict (id) do update set client_id = excluded.client_id, store_name = excluded.store_name,
      sales_id = excluded.sales_id, sales_name = excluded.sales_name, sku = excluded.sku,
      product_name = excluded.product_name, category = excluded.category, qty_consigned = excluded.qty_consigned,
      qty_paid = excluded.qty_paid, qty_returned = excluded.qty_returned, qty_remaining = excluded.qty_remaining,
      remaining_value = excluded.remaining_value, physical_qty = excluded.physical_qty, stock_status = excluded.stock_status,
      data = excluded.data, updated_at = now();
  end if;
end;
$$;


commit;

-- ================= 202612030006_fade_manager_sales_scope.sql =================
begin;

-- Keep Rudin visible in the confirmed Aru roster even when the workbook has
-- no current target or invoice row for this member. Preserve any existing row.
insert into public.fade_sales (id, name, username, is_active, target_monthly, data)
values ('SLS-RUD', 'Rudin', 'sales_rudin', true, 0, '{}'::jsonb)
on conflict (id) do nothing;

-- Normalize only the confirmed alias. Keep names as display values elsewhere.
create or replace function public.fade_canonical_sales_name(candidate text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when lower(regexp_replace(btrim(coalesce(candidate, '')), '[[:space:]]+', ' ', 'g')) = 'roland' then 'ronald'
    else lower(regexp_replace(btrim(coalesce(candidate, '')), '[[:space:]]+', ' ', 'g'))
  end
$$;

revoke all on function public.fade_canonical_sales_name(text) from public, anon;
grant execute on function public.fade_canonical_sales_name(text) to authenticated;

-- Readable from RLS predicates without querying invoice or ledger tables.
create or replace function public.fade_is_aru_active_sales_id(candidate_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'sales_manager'
    and exists (
      select 1
      from public.fade_sales as s
      where s.id = candidate_id
        and s.is_active
        and ((s.id = 'SLS-ALD' and public.fade_canonical_sales_name(s.name) = 'aldy')
          or (s.id = 'SLS-AKI' and public.fade_canonical_sales_name(s.name) = 'akim')
          or (s.id = 'SLS-NIK' and public.fade_canonical_sales_name(s.name) = 'niko')
          or (s.id = 'SLS-RUD' and public.fade_canonical_sales_name(s.name) = 'rudin')
          or (s.id = 'SLS-ROL' and public.fade_canonical_sales_name(s.name) = 'ronald'))
    )
$$;

create or replace function public.fade_is_aru_active_sales_name(candidate_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'sales_manager'
    and public.fade_canonical_sales_name(candidate_name) in ('aldy', 'akim', 'niko', 'rudin', 'ronald')
    and (select count(*) = 1 and bool_and(s.is_active and public.fade_is_aru_active_sales_id(s.id))
      from public.fade_sales as s
      where public.fade_canonical_sales_name(s.name) = public.fade_canonical_sales_name(candidate_name))
$$;

-- Name-based workbook attribution is accepted for an individual Sales user
-- only when it resolves to that account's one stable Sales ID.
create or replace function public.fade_sales_attribution_is_current(candidate_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'sales'
    and nullif(public.fade_canonical_sales_name(candidate_name), '') is not null
    and (select count(*) = 1 and bool_and(s.id = public.fade_current_sales_id())
      from public.fade_sales as s
      where public.fade_canonical_sales_name(s.name) = public.fade_canonical_sales_name(candidate_name))
$$;

-- A full invoice row is visible to Manager Aru only when every Sales/PIC
-- attribution embedded in the JSON belongs to the active five-person team.
-- No invoice/ledger subquery here, so this helper cannot recurse through RLS.
create or replace function public.fade_manager_can_read_active_sales_data(candidate_sales_id text, source_data jsonb)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'sales_manager'
    and public.fade_is_aru_active_sales_id(candidate_sales_id)
    and not exists (
      select 1
      from jsonb_each_text(case when jsonb_typeof(source_data) = 'object' then source_data else '{}'::jsonb end) as field(key, value)
      where lower(field.key) ~ '(sales|pic)'
        and case
          when lower(field.key) ~ '(salesid|sales_id|picid|pic_id)$' then
            btrim(field.value) <> ''
            and lower(btrim(field.value)) <> 'no sales'
            and not public.fade_is_aru_active_sales_id(btrim(field.value))
          else
            btrim(field.value) <> ''
            and lower(btrim(field.value)) <> 'no sales'
            and not public.fade_is_aru_active_sales_name(field.value)
        end
    )
$$;

create or replace function public.fade_sales_can_read_own_sales_data(source_data jsonb)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'sales'
    and not exists (
      select 1
      from jsonb_each_text(case when jsonb_typeof(source_data) = 'object' then source_data else '{}'::jsonb end) as field(key, value)
      where lower(field.key) ~ '(sales|pic)'
        and case
          when lower(field.key) ~ '(salesid|sales_id|picid|pic_id)$' then
            btrim(field.value) <> ''
            and lower(btrim(field.value)) <> 'no sales'
            and btrim(field.value) <> public.fade_current_sales_id()
          else
            btrim(field.value) <> ''
            and lower(btrim(field.value)) <> 'no sales'
            and not public.fade_sales_attribution_is_current(field.value)
        end
    )
$$;

revoke all on function public.fade_is_aru_active_sales_id(text) from public, anon;
revoke all on function public.fade_is_aru_active_sales_name(text) from public, anon;
revoke all on function public.fade_sales_attribution_is_current(text) from public, anon;
revoke all on function public.fade_manager_can_read_active_sales_data(text, jsonb) from public, anon;
revoke all on function public.fade_sales_can_read_own_sales_data(jsonb) from public, anon;
grant execute on function public.fade_is_aru_active_sales_id(text) to authenticated;
grant execute on function public.fade_is_aru_active_sales_name(text) to authenticated;
grant execute on function public.fade_sales_attribution_is_current(text) to authenticated;
grant execute on function public.fade_manager_can_read_active_sales_data(text, jsonb) to authenticated;
grant execute on function public.fade_sales_can_read_own_sales_data(jsonb) to authenticated;

-- Collection is a deliberately narrow projection. It never returns invoice
-- totals, outstanding balances, raw invoice JSON, or historical/order owner.
create or replace function public.fade_scoped_collection_payments()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_role text := public.fade_current_role();
  current_sales_id text := public.fade_current_sales_id();
  payment_rows jsonb := '[]'::jsonb;
  ledger_count integer := 0;
  snapshot_count integer := 0;
begin
  if caller_role not in ('sales_manager', 'sales') then
    return jsonb_build_object('basis', 'unavailable', 'payments', payment_rows);
  end if;

  with visible_payments as (
    select
      p.id::text as id,
      p.invoice_id::text as invoice_id,
      to_char(p.payment_date, 'YYYY-MM-DD') as payment_date,
      p.amount::numeric as amount,
      s.name as sales_name,
      i.store_name,
      to_char(i.invoice_date, 'YYYY-MM-DD') as invoice_date,
      case
        when public.fade_canonical_sales_name(coalesce(nullif(btrim(i.data ->> 'salesKpiOrder'), ''), nullif(btrim(i.data ->> 'sales_kpi_order'), ''), nullif(btrim(i.data ->> 'salesKpi'), ''), nullif(btrim(i.data ->> 'sales_kpi'), ''), '')) = '' then 'unknown'
        when public.fade_canonical_sales_name(coalesce(nullif(btrim(i.data ->> 'salesKpiOrder'), ''), nullif(btrim(i.data ->> 'sales_kpi_order'), ''), nullif(btrim(i.data ->> 'salesKpi'), ''), nullif(btrim(i.data ->> 'sales_kpi'), ''), '')) = public.fade_canonical_sales_name(s.name) then 'own'
        else 'handover'
      end as origin_type,
      'ledger'::text as source_type
    from public.fade_payment_ledger as p
    join public.fade_invoices as i on i.id = p.invoice_id
    join public.fade_sales as s on s.id = p.sales_id
    where p.amount > 0
      and ((caller_role = 'sales_manager' and public.fade_is_aru_active_sales_id(p.sales_id))
        or (caller_role = 'sales' and p.sales_id = current_sales_id))

    union all

    select
      null::text as id,
      i.id::text as invoice_id,
      coalesce(nullif(btrim(i.data ->> 'lastPaymentDate'), ''), nullif(btrim(i.data ->> 'last_payment_date'), ''), nullif(btrim(i.data ->> 'tglBayarTerakhir'), ''), nullif(btrim(i.data ->> 'tanggal_bayar_terakhir'), '')) as payment_date,
      i.paid_total::numeric as amount,
      s.name as sales_name,
      i.store_name,
      to_char(i.invoice_date, 'YYYY-MM-DD') as invoice_date,
      case
        when public.fade_canonical_sales_name(coalesce(nullif(btrim(i.data ->> 'salesKpiOrder'), ''), nullif(btrim(i.data ->> 'sales_kpi_order'), ''), nullif(btrim(i.data ->> 'salesKpi'), ''), nullif(btrim(i.data ->> 'sales_kpi'), ''), '')) = '' then 'unknown'
        when public.fade_canonical_sales_name(coalesce(nullif(btrim(i.data ->> 'salesKpiOrder'), ''), nullif(btrim(i.data ->> 'sales_kpi_order'), ''), nullif(btrim(i.data ->> 'salesKpi'), ''), nullif(btrim(i.data ->> 'sales_kpi'), ''), '')) = public.fade_canonical_sales_name(s.name) then 'own'
        else 'handover'
      end as origin_type,
      'invoice_snapshot'::text as source_type
    from public.fade_invoices as i
    join public.fade_sales as s
      on public.fade_canonical_sales_name(s.name) = public.fade_canonical_sales_name(
        coalesce(nullif(btrim(i.data ->> 'salesKpiPembayaran'), ''), nullif(btrim(i.data ->> 'sales_kpi_pembayaran'), ''), '')
      )
    where i.paid_total > 0
      and coalesce(nullif(btrim(i.data ->> 'lastPaymentDate'), ''), nullif(btrim(i.data ->> 'last_payment_date'), ''), nullif(btrim(i.data ->> 'tglBayarTerakhir'), ''), nullif(btrim(i.data ->> 'tanggal_bayar_terakhir'), ''), '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and not exists (select 1 from public.fade_payment_ledger as p where p.invoice_id = i.id)
      and ((caller_role = 'sales_manager' and public.fade_is_aru_active_sales_name(s.name) and s.is_active)
        or (caller_role = 'sales' and s.id = current_sales_id))
  ), ordered_payments as (
    select * from visible_payments
    order by payment_date, invoice_id, id nulls first
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', id,
      'invoiceId', invoice_id,
      'date', payment_date,
      'amount', amount,
      'salesName', sales_name,
      'storeName', store_name,
      'invoiceDate', invoice_date,
      'originType', origin_type,
      'sourceType', source_type
    )), '[]'::jsonb),
    count(*) filter (where source_type = 'ledger')::integer,
    count(*) filter (where source_type = 'invoice_snapshot')::integer
  into payment_rows, ledger_count, snapshot_count
  from ordered_payments;

  return jsonb_build_object(
    'basis', case
      when ledger_count > 0 and snapshot_count > 0 then 'mixed'
      when ledger_count > 0 then 'ledger'
      when snapshot_count > 0 then 'invoice_snapshot'
      else 'unavailable'
    end,
    'payments', payment_rows
  );
end;
$$;

revoke all on function public.fade_scoped_collection_payments() from public, anon;
grant execute on function public.fade_scoped_collection_payments() to authenticated;

drop policy if exists fade_sales_read_by_role on public.fade_sales;
create policy fade_sales_read_by_role on public.fade_sales
  for select to authenticated
  using (
    public.fade_current_role() = 'admin'
    or (public.fade_current_role() = 'sales_manager' and public.fade_manager_can_read_active_sales_data(id, data))
    or (public.fade_current_role() = 'sales' and id = public.fade_current_sales_id() and public.fade_sales_can_read_own_sales_data(data))
  );

drop policy if exists fade_stores_read_by_role on public.fade_stores;
create policy fade_stores_read_by_role on public.fade_stores
  for select to authenticated
  using (
    public.fade_current_role() = 'admin'
    or (public.fade_current_role() = 'sales_manager' and exists (
      select 1 from public.fade_invoices as i
      where i.store_id = fade_stores.id
        and public.fade_manager_can_read_active_sales_data(i.sales_id, i.data)
        and public.fade_manager_can_read_active_sales_data(i.sales_id, fade_stores.data)
    ))
    or (public.fade_current_role() = 'sales' and exists (
      select 1 from public.fade_invoices as i
      where i.store_id = fade_stores.id
        and public.fade_sales_can_read_own_sales_data(fade_stores.data)
        and (i.sales_id = public.fade_current_sales_id()
          or public.fade_sales_attribution_is_current(
            coalesce(nullif(btrim(i.data ->> 'salesKpiOrder'), ''), nullif(btrim(i.data ->> 'sales_kpi_order'), ''), nullif(btrim(i.data ->> 'salesKpi'), ''), nullif(btrim(i.data ->> 'sales_kpi'), ''))
          ))
    ))
  );

drop policy if exists fade_invoices_read_by_role on public.fade_invoices;
create policy fade_invoices_read_by_role on public.fade_invoices
  for select to authenticated
  using (
    public.fade_current_role() = 'admin'
    or (public.fade_current_role() = 'sales_manager' and public.fade_manager_can_read_active_sales_data(sales_id, data))
    or (public.fade_current_role() = 'sales'
      and (
        sales_id = public.fade_current_sales_id()
        or public.fade_sales_attribution_is_current(
          coalesce(nullif(btrim(data ->> 'salesKpiOrder'), ''), nullif(btrim(data ->> 'sales_kpi_order'), ''), nullif(btrim(data ->> 'salesKpi'), ''), nullif(btrim(data ->> 'sales_kpi'), ''))
        )
      )
    )
  );

drop policy if exists fade_targets_read_by_role on public.fade_targets;
create policy fade_targets_read_by_role on public.fade_targets
  for select to authenticated
  using (
    public.fade_current_role() = 'admin'
    or (public.fade_current_role() = 'sales_manager' and public.fade_manager_can_read_active_sales_data(sales_id, data))
    or (public.fade_current_role() = 'sales' and sales_id = public.fade_current_sales_id() and public.fade_sales_can_read_own_sales_data(data))
  );

drop policy if exists fade_rewards_read_by_role on public.fade_rewards;
create policy fade_rewards_read_by_role on public.fade_rewards
  for select to authenticated
  using (
    public.fade_current_role() = 'admin'
    or (public.fade_current_role() = 'sales_manager' and exists (
      select 1 from public.fade_invoices as i
      where i.store_id = fade_rewards.store_id
        and (i.id = nullif(btrim(fade_rewards.data ->> 'primaryInvoiceId'), '')
          or i.id = any(regexp_split_to_array(coalesce(fade_rewards.data ->> 'relatedInvoiceIds', ''), '[;,|[:space:]]+')))
        and public.fade_manager_can_read_active_sales_data(i.sales_id, i.data)
        and public.fade_manager_can_read_active_sales_data(i.sales_id, fade_rewards.data)
    ))
    or (public.fade_current_role() = 'sales' and exists (
      select 1 from public.fade_invoices as i
      where i.store_id = fade_rewards.store_id
        and (i.id = nullif(btrim(fade_rewards.data ->> 'primaryInvoiceId'), '')
          or i.id = any(regexp_split_to_array(coalesce(fade_rewards.data ->> 'relatedInvoiceIds', ''), '[;,|[:space:]]+')))
        and public.fade_sales_can_read_own_sales_data(fade_rewards.data)
        and (i.sales_id = public.fade_current_sales_id()
          or public.fade_sales_attribution_is_current(
            coalesce(nullif(btrim(i.data ->> 'salesKpiOrder'), ''), nullif(btrim(i.data ->> 'sales_kpi_order'), ''), nullif(btrim(i.data ->> 'salesKpi'), ''), nullif(btrim(i.data ->> 'sales_kpi'), ''))
          ))
    ))
  );

drop policy if exists fade_consignment_read_by_role on public.fade_consignment_balances;
create policy fade_consignment_read_by_role on public.fade_consignment_balances
  for select to authenticated
  using (
    public.fade_current_role() = 'admin'
    or (public.fade_current_role() = 'sales_manager' and public.fade_manager_can_read_active_sales_data(sales_id, data))
    or (public.fade_current_role() = 'sales' and sales_id = public.fade_current_sales_id() and public.fade_sales_can_read_own_sales_data(data))
  );

-- No non-Admin role receives the raw payment ledger through table SELECT.
drop policy if exists fade_payment_ledger_read_by_role on public.fade_payment_ledger;
create policy fade_payment_ledger_read_by_role on public.fade_payment_ledger
  for select to authenticated
  using (public.fade_current_role() = 'admin');

-- Remove the broad helpers from earlier policies after all dependent policies
-- have been replaced in this transaction.
drop function if exists public.fade_manager_can_read_invoice(text);
revoke all on function public.fade_sales_collected_invoice(text) from public, anon, authenticated;
drop function if exists public.fade_sales_collected_invoice(text);

commit;

-- ================= 202612040007_fade_reward_scope_lookup.sql =================
begin;

-- Resolve reward references inside a bounded, indexed lookup rather than
-- re-running invoice RLS for every row of a correlated policy subquery.
-- Keep the same store, invoice attribution, and reward attribution checks.
create or replace function public.fade_can_read_reward(candidate_store_id text, source_data jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_role text := public.fade_current_role();
  caller_sales_id text := public.fade_current_sales_id();
  invoice_ids text[] := array_append(
    regexp_split_to_array(coalesce(source_data ->> 'relatedInvoiceIds', ''), '[;,|[:space:]]+'),
    nullif(btrim(source_data ->> 'primaryInvoiceId'), '')
  );
begin
  if caller_role = 'admin' then return true; end if;
  if caller_role = 'sales_manager' then
    return exists (
      select 1 from public.fade_invoices i
      where i.id = any(invoice_ids)
        and i.store_id = candidate_store_id
        and public.fade_manager_can_read_active_sales_data(i.sales_id, i.data)
        and public.fade_manager_can_read_active_sales_data(i.sales_id, source_data)
    );
  end if;
  if caller_role = 'sales' then
    return public.fade_sales_can_read_own_sales_data(source_data) and exists (
      select 1 from public.fade_invoices i
      where i.id = any(invoice_ids)
        and i.store_id = candidate_store_id
        and (i.sales_id = caller_sales_id or public.fade_sales_attribution_is_current(
          coalesce(nullif(btrim(i.data ->> 'salesKpiOrder'), ''), nullif(btrim(i.data ->> 'sales_kpi_order'), ''), nullif(btrim(i.data ->> 'salesKpi'), ''), nullif(btrim(i.data ->> 'sales_kpi'), ''))
        ))
    );
  end if;
  return false;
end;
$$;

revoke all on function public.fade_can_read_reward(text, jsonb) from public, anon;
grant execute on function public.fade_can_read_reward(text, jsonb) to authenticated;

drop policy if exists fade_rewards_read_by_role on public.fade_rewards;
create policy fade_rewards_read_by_role on public.fade_rewards
  for select to authenticated
  using (public.fade_can_read_reward(store_id, data));

commit;

-- ================= 202612040008_correct_aru_roster_and_bound_consignment_rls.sql =================
begin;

-- Nurdin is the active Aru member with existing data. Rudin is a separate
-- new Sales account and remains outside Manager Aru's team scope.
create or replace function public.fade_is_aru_active_sales_id(candidate_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'sales_manager'
    and exists (
      select 1
      from public.fade_sales as s
      where s.id = candidate_id
        and s.is_active
        and ((s.id = 'SLS-ALD' and public.fade_canonical_sales_name(s.name) = 'aldy')
          or (s.id = 'SLS-AKI' and public.fade_canonical_sales_name(s.name) = 'akim')
          or (s.id = 'SLS-NIK' and public.fade_canonical_sales_name(s.name) = 'niko')
          or (s.id = 'SLS-NUR' and public.fade_canonical_sales_name(s.name) = 'nurdin')
          or (s.id = 'SLS-ROL' and public.fade_canonical_sales_name(s.name) = 'ronald'))
    )
$$;

create or replace function public.fade_is_aru_active_sales_name(candidate_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'sales_manager'
    and public.fade_canonical_sales_name(candidate_name) in ('aldy', 'akim', 'niko', 'nurdin', 'ronald')
    and (select count(*) = 1 and bool_and(s.is_active and public.fade_is_aru_active_sales_id(s.id))
      from public.fade_sales as s
      where public.fade_canonical_sales_name(s.name) = public.fade_canonical_sales_name(candidate_name))
$$;

-- Reject non-team IDs before parsing JSON. This keeps RLS checks over large
-- Consignment tables bounded while preserving the same attribution rules.
create or replace function public.fade_manager_can_read_active_sales_data(candidate_sales_id text, source_data jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.fade_current_role() is distinct from 'sales_manager' then
    return false;
  end if;

  if candidate_sales_id is null
    or candidate_sales_id not in ('SLS-ALD', 'SLS-AKI', 'SLS-NIK', 'SLS-NUR', 'SLS-ROL')
    or not public.fade_is_aru_active_sales_id(candidate_sales_id) then
    return false;
  end if;

  if source_data is null or jsonb_typeof(source_data) <> 'object' then
    return true;
  end if;

  return not exists (
    select 1
    from jsonb_each_text(source_data) as field(key, value)
    where lower(field.key) ~ '(sales|pic)'
      and case
        when lower(field.key) ~ '(salesid|sales_id|picid|pic_id)$' then
          btrim(field.value) <> ''
          and lower(btrim(field.value)) <> 'no sales'
          and btrim(field.value) not in ('SLS-ALD', 'SLS-AKI', 'SLS-NIK', 'SLS-NUR', 'SLS-ROL')
        else
          btrim(field.value) <> ''
          and lower(btrim(field.value)) <> 'no sales'
          and not public.fade_is_aru_active_sales_name(field.value)
      end
  );
end;
$$;

revoke all on function public.fade_is_aru_active_sales_id(text) from public, anon;
revoke all on function public.fade_is_aru_active_sales_name(text) from public, anon;
revoke all on function public.fade_manager_can_read_active_sales_data(text, jsonb) from public, anon;
grant execute on function public.fade_is_aru_active_sales_id(text) to authenticated;
grant execute on function public.fade_is_aru_active_sales_name(text) to authenticated;
grant execute on function public.fade_manager_can_read_active_sales_data(text, jsonb) to authenticated;

commit;

-- ================= 202612040009_ignore_sales_mapping_metadata_in_rls.sql =================
begin;

create or replace function public.fade_manager_can_read_active_sales_data(candidate_sales_id text, source_data jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.fade_current_role() is distinct from 'sales_manager' then
    return false;
  end if;

  if candidate_sales_id is null
    or candidate_sales_id not in ('SLS-ALD', 'SLS-AKI', 'SLS-NIK', 'SLS-NUR', 'SLS-ROL')
    or not public.fade_is_aru_active_sales_id(candidate_sales_id) then
    return false;
  end if;

  if source_data is null or jsonb_typeof(source_data) <> 'object' then
    return true;
  end if;

  return not exists (
    select 1
    from jsonb_each_text(source_data) as field(key, value)
    where lower(field.key) ~ '(sales|pic)'
      and lower(field.key) <> 'salesmappingstatus'
      and case
        when lower(field.key) ~ '(salesid|sales_id|picid|pic_id)$' then
          btrim(field.value) <> ''
          and lower(btrim(field.value)) <> 'no sales'
          and btrim(field.value) not in ('SLS-ALD', 'SLS-AKI', 'SLS-NIK', 'SLS-NUR', 'SLS-ROL')
        else
          btrim(field.value) <> ''
          and lower(btrim(field.value)) <> 'no sales'
          and not public.fade_is_aru_active_sales_name(field.value)
      end
  );
end;
$$;

create or replace function public.fade_sales_can_read_own_sales_data(source_data jsonb)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'sales'
    and not exists (
      select 1
      from jsonb_each_text(case when jsonb_typeof(source_data) = 'object' then source_data else '{}'::jsonb end) as field(key, value)
      where lower(field.key) ~ '(sales|pic)'
        and lower(field.key) <> 'salesmappingstatus'
        and case
          when lower(field.key) ~ '(salesid|sales_id|picid|pic_id)$' then
            btrim(field.value) <> ''
            and lower(btrim(field.value)) <> 'no sales'
            and btrim(field.value) <> public.fade_current_sales_id()
          else
            btrim(field.value) <> ''
            and lower(btrim(field.value)) <> 'no sales'
            and not public.fade_sales_attribution_is_current(field.value)
        end
    )
$$;

commit;

-- ================= 202612040010_manager_scope_includes_aru_and_handover.sql =================
begin;

-- Revisi 4 Des 2026:
-- 1. Akun Sales Manager (Aru) harus melihat data Aru sendiri, bukan hanya lima anggota tim.
-- 2. Invoice limpahan (order oleh sales historis, PIC sekarang anggota tim) tetap terlihat
--    oleh Manager dan PIC baru. Sebelumnya baris disembunyikan bila ADA atribusi sales
--    historis di data JSON, sehingga angka per sales kecil dan "Hasil limpahan" = 0.
-- Atribusi KPI order/penjualan tetap dihitung di aplikasi berdasarkan Sales_KPI_Order.

create or replace function public.fade_is_aru_active_sales_id(candidate_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'sales_manager'
    and exists (
      select 1
      from public.fade_sales as s
      where s.id = candidate_id
        and s.is_active
        and ((s.id = 'SLS-ARU' and public.fade_canonical_sales_name(s.name) = 'aru')
          or (s.id = 'SLS-ALD' and public.fade_canonical_sales_name(s.name) = 'aldy')
          or (s.id = 'SLS-AKI' and public.fade_canonical_sales_name(s.name) = 'akim')
          or (s.id = 'SLS-NIK' and public.fade_canonical_sales_name(s.name) = 'niko')
          or (s.id = 'SLS-NUR' and public.fade_canonical_sales_name(s.name) = 'nurdin')
          or (s.id = 'SLS-ROL' and public.fade_canonical_sales_name(s.name) = 'ronald'))
    )
$$;

create or replace function public.fade_is_aru_active_sales_name(candidate_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'sales_manager'
    and public.fade_canonical_sales_name(candidate_name) in ('aru', 'aldy', 'akim', 'niko', 'nurdin', 'ronald')
    and (select count(*) = 1 and bool_and(s.is_active and public.fade_is_aru_active_sales_id(s.id))
      from public.fade_sales as s
      where public.fade_canonical_sales_name(s.name) = public.fade_canonical_sales_name(candidate_name))
$$;

-- Baris terlihat oleh Manager bila PIC/pemilik baris (sales_id) ada di cakupan Aru + tim.
create or replace function public.fade_manager_can_read_active_sales_data(candidate_sales_id text, source_data jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.fade_current_role() is distinct from 'sales_manager' then
    return false;
  end if;
  return candidate_sales_id is not null
    and candidate_sales_id in ('SLS-ARU', 'SLS-ALD', 'SLS-AKI', 'SLS-NIK', 'SLS-NUR', 'SLS-ROL')
    and public.fade_is_aru_active_sales_id(candidate_sales_id);
end;
$$;

-- Akun Sales: kepemilikan baris sudah dicek di setiap policy (sales_id / atribusi order),
-- jadi histori onboarding/handover di data JSON tidak lagi menyembunyikan baris milik PIC.
create or replace function public.fade_sales_can_read_own_sales_data(source_data jsonb)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'sales'
$$;

revoke all on function public.fade_is_aru_active_sales_id(text) from public, anon;
revoke all on function public.fade_is_aru_active_sales_name(text) from public, anon;
revoke all on function public.fade_manager_can_read_active_sales_data(text, jsonb) from public, anon;
revoke all on function public.fade_sales_can_read_own_sales_data(jsonb) from public, anon;
grant execute on function public.fade_is_aru_active_sales_id(text) to authenticated;
grant execute on function public.fade_is_aru_active_sales_name(text) to authenticated;
grant execute on function public.fade_manager_can_read_active_sales_data(text, jsonb) to authenticated;
grant execute on function public.fade_sales_can_read_own_sales_data(jsonb) to authenticated;

commit;

-- ================= 202612040011_import_statement_timeout.sql =================
-- Impor master (5 sheet, ~5.000 baris + snapshot pemulihan) melewati batas
-- bawaan Supabase 8 detik untuk role authenticated, sehingga upload ulang gagal
-- dengan "canceling statement due to statement timeout". Naikkan ke 120 detik.
alter role authenticated set statement_timeout = '120s';
notify pgrst, 'reload config';

-- ================= 202612040012_remove_rudin_alias.sql =================
-- "Rudin" adalah salah tulis untuk Nurdin (konfirmasi klien 4 Des 2026).
-- Hapus entri roster kosong SLS-RUD bila tidak dipakai data apa pun.
delete from public.fade_sales s
where s.id = 'SLS-RUD'
  and not exists (select 1 from public.fade_invoices i where i.sales_id = s.id)
  and not exists (select 1 from public.fade_targets t where t.sales_id = s.id)
  and not exists (select 1 from public.fade_profiles p where p.sales_id = s.id)
  and not exists (select 1 from public.fade_consignment_balances c where c.sales_id = s.id);

-- 202612040013_roland_to_ronald.sql
-- Revisi 4 Des 2026: "Roland" di master data adalah salah ketik untuk Ronald (SLS-ROL).
update public.fade_invoices set data = regexp_replace(data::text, '\mRoland\M', 'Ronald', 'g')::jsonb, store_name = regexp_replace(store_name, '\mRoland\M', 'Ronald', 'g') where data::text ~ '\mRoland\M' or store_name ~ '\mRoland\M';
update public.fade_consignment_balances set sales_name = regexp_replace(sales_name, '\mRoland\M', 'Ronald', 'g'), data = regexp_replace(data::text, '\mRoland\M', 'Ronald', 'g')::jsonb where sales_name ~ '\mRoland\M' or data::text ~ '\mRoland\M';
update public.fade_rewards set data = regexp_replace(data::text, '\mRoland\M', 'Ronald', 'g')::jsonb where data::text ~ '\mRoland\M';
update public.fade_targets set data = regexp_replace(data::text, '\mRoland\M', 'Ronald', 'g')::jsonb where data::text ~ '\mRoland\M';
update public.fade_stores set data = regexp_replace(data::text, '\mRoland\M', 'Ronald', 'g')::jsonb where data::text ~ '\mRoland\M';
update public.fade_sales set data = regexp_replace(data::text, '\mRoland\M', 'Ronald', 'g')::jsonb, name = regexp_replace(name, '\mRoland\M', 'Ronald', 'g') where data::text ~ '\mRoland\M' or name ~ '\mRoland\M';

-- 202612040014_unpaid_collector_is_pic.sql
-- Revisi 4 Des 2026: invoice yang belum lunas menjadi tanggung jawab penagihan PIC sekarang (PIC_Performance).
update public.fade_invoices
set data = jsonb_set(data, '{salesKpiPembayaran}', to_jsonb(coalesce(nullif(btrim(data->>'picPerformance'), ''), data->>'salesSaatIni')))
where coalesce(nullif(btrim(data->>'picPerformance'), ''), nullif(btrim(data->>'salesSaatIni'), '')) is not null
  and coalesce((data->>'outstanding')::numeric,
        coalesce((data->>'invoiceTotal')::numeric, 0) - coalesce((data->>'otherSettlement')::numeric, 0) - coalesce((data->>'paidTotal')::numeric, 0)) > 0
  and coalesce(data->>'salesKpiPembayaran', '') is distinct from coalesce(nullif(btrim(data->>'picPerformance'), ''), data->>'salesSaatIni');

-- 202612050015_data_as_of.sql
-- Revisi 5 Des 2026: tanggal data terakhir (global) untuk semua role, supaya dashboard otomatis
-- mengikuti data terakhir yang di-upload (bulan default + "Data per ...").
create or replace function public.fade_data_as_of()
returns date
language sql
stable
security definer
set search_path = public
as $$
  select least(
    (now() at time zone 'Asia/Jakarta')::date,
    greatest(
      coalesce((select max(invoice_date) from public.fade_invoices), date '2026-11-30'),
      coalesce((
        select max(substring(coalesce(data->>'lastPaymentDate', data->>'last_payment_date') from '^\d{4}-\d{2}-\d{2}')::date)
        from public.fade_invoices
        where coalesce(data->>'lastPaymentDate', data->>'last_payment_date') ~ '^\d{4}-\d{2}-\d{2}'
      ), date '2026-11-30')
    )
  );
$$;

revoke all on function public.fade_data_as_of() from public;
grant execute on function public.fade_data_as_of() to authenticated;
notify pgrst, 'reload schema';
