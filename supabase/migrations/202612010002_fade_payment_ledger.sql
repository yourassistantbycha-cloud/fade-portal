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
