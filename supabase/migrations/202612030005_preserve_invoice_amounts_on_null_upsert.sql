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
