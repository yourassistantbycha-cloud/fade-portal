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
