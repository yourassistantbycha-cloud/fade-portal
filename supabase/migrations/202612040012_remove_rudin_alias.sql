-- "Rudin" adalah salah tulis untuk Nurdin (konfirmasi klien 4 Des 2026).
-- Hapus entri roster kosong SLS-RUD bila tidak dipakai data apa pun.
delete from public.fade_sales s
where s.id = 'SLS-RUD'
  and not exists (select 1 from public.fade_invoices i where i.sales_id = s.id)
  and not exists (select 1 from public.fade_targets t where t.sales_id = s.id)
  and not exists (select 1 from public.fade_profiles p where p.sales_id = s.id)
  and not exists (select 1 from public.fade_consignment_balances c where c.sales_id = s.id);
