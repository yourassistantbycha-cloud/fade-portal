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
