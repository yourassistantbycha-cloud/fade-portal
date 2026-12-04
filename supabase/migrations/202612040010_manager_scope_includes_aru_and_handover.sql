begin;

-- Revisi 4 Des 2026:
-- 1. Akun Sales Manager (Aru) harus melihat data Aru sendiri, bukan hanya lima anggota tim.
-- 2. Invoice limpahan (order oleh sales historis, PIC sekarang anggota tim) tetap terlihat
--    oleh Manager dan PIC baru. Sebelumnya baris disembunyikan bila ADA atribusi sales
--    historis di data JSON, sehingga angka per sales kecil dan "Hasil limpahan" = 0.
-- Atribusi KPI order/penjualan tetap dihitung di aplikasi berdasarkan Sales_KPI_Order.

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
        and ((s.id = 'SLS-ARU' and public.fade_canonical_sales_name(s.name) = 'aru')
          or (s.id = 'SLS-ALD' and public.fade_canonical_sales_name(s.name) = 'aldy')
          or (s.id = 'SLS-AKI' and public.fade_canonical_sales_name(s.name) = 'akim')
          or (s.id = 'SLS-NIK' and public.fade_canonical_sales_name(s.name) = 'niko')
          or (s.id = 'SLS-NUR' and public.fade_canonical_sales_name(s.name) = 'nurdin')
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
    and public.fade_canonical_sales_name(candidate_name) in ('aru', 'aldy', 'akim', 'niko', 'nurdin', 'ronald')
    and (select count(*) = 1 and bool_and(s.is_active and public.fade_is_aru_active_sales_id(s.id))
      from public.fade_sales as s
      where public.fade_canonical_sales_name(s.name) = public.fade_canonical_sales_name(candidate_name))
$$;

-- Baris terlihat oleh Manager bila PIC/pemilik baris (sales_id) ada di cakupan Aru + tim.
create or replace function public.fade_manager_can_read_active_sales_data(candidate_sales_id text, source_data jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.fade_current_role() is distinct from 'sales_manager' then
    return false;
  end if;
  return candidate_sales_id is not null
    and candidate_sales_id in ('SLS-ARU', 'SLS-ALD', 'SLS-AKI', 'SLS-NIK', 'SLS-NUR', 'SLS-ROL')
    and public.fade_is_aru_active_sales_id(candidate_sales_id);
end;
$$;

-- Akun Sales: kepemilikan baris sudah dicek di setiap policy (sales_id / atribusi order),
-- jadi histori onboarding/handover di data JSON tidak lagi menyembunyikan baris milik PIC.
create or replace function public.fade_sales_can_read_own_sales_data(source_data jsonb)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fade_current_role() = 'sales'
$$;

revoke all on function public.fade_is_aru_active_sales_id(text) from public, anon;
revoke all on function public.fade_is_aru_active_sales_name(text) from public, anon;
revoke all on function public.fade_manager_can_read_active_sales_data(text, jsonb) from public, anon;
revoke all on function public.fade_sales_can_read_own_sales_data(jsonb) from public, anon;
grant execute on function public.fade_is_aru_active_sales_id(text) to authenticated;
grant execute on function public.fade_is_aru_active_sales_name(text) to authenticated;
grant execute on function public.fade_manager_can_read_active_sales_data(text, jsonb) to authenticated;
grant execute on function public.fade_sales_can_read_own_sales_data(jsonb) to authenticated;

commit;
