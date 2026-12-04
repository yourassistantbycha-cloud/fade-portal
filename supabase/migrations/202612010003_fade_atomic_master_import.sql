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
