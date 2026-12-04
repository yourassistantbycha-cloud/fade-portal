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
