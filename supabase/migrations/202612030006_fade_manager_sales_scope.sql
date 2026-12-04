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
