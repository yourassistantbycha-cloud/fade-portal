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
