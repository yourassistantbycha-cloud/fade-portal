begin;

-- Nurdin is the active Aru member with existing data. Rudin is a separate
-- new Sales account and remains outside Manager Aru's team scope.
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
    and public.fade_canonical_sales_name(candidate_name) in ('aldy', 'akim', 'niko', 'nurdin', 'ronald')
    and (select count(*) = 1 and bool_and(s.is_active and public.fade_is_aru_active_sales_id(s.id))
      from public.fade_sales as s
      where public.fade_canonical_sales_name(s.name) = public.fade_canonical_sales_name(candidate_name))
$$;

-- Reject non-team IDs before parsing JSON. This keeps RLS checks over large
-- Consignment tables bounded while preserving the same attribution rules.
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

  if candidate_sales_id is null
    or candidate_sales_id not in ('SLS-ALD', 'SLS-AKI', 'SLS-NIK', 'SLS-NUR', 'SLS-ROL')
    or not public.fade_is_aru_active_sales_id(candidate_sales_id) then
    return false;
  end if;

  if source_data is null or jsonb_typeof(source_data) <> 'object' then
    return true;
  end if;

  return not exists (
    select 1
    from jsonb_each_text(source_data) as field(key, value)
    where lower(field.key) ~ '(sales|pic)'
      and case
        when lower(field.key) ~ '(salesid|sales_id|picid|pic_id)$' then
          btrim(field.value) <> ''
          and lower(btrim(field.value)) <> 'no sales'
          and btrim(field.value) not in ('SLS-ALD', 'SLS-AKI', 'SLS-NIK', 'SLS-NUR', 'SLS-ROL')
        else
          btrim(field.value) <> ''
          and lower(btrim(field.value)) <> 'no sales'
          and not public.fade_is_aru_active_sales_name(field.value)
      end
  );
end;
$$;

revoke all on function public.fade_is_aru_active_sales_id(text) from public, anon;
revoke all on function public.fade_is_aru_active_sales_name(text) from public, anon;
revoke all on function public.fade_manager_can_read_active_sales_data(text, jsonb) from public, anon;
grant execute on function public.fade_is_aru_active_sales_id(text) to authenticated;
grant execute on function public.fade_is_aru_active_sales_name(text) to authenticated;
grant execute on function public.fade_manager_can_read_active_sales_data(text, jsonb) to authenticated;

commit;
