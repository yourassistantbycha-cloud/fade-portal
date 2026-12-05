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
