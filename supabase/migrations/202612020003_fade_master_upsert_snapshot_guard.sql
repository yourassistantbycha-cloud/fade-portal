begin;

do $migration$
declare
  definition text;
begin
  select pg_get_functiondef('public.fade_import_master_dataset(jsonb)'::regprocedure)
    into definition;

  definition := replace(
    definition,
    'delete from public.fade_import_snapshots;',
    'delete from public.fade_import_snapshots where upload_id is not null;'
  );

  if position('select r.id, r.name, r.username' in definition) = 0 then
    raise exception 'Expected Sales import statement not found';
  end if;

  execute replace(
    definition,
    'select r.id, r.name, r.username',
    'select r.id, case when r.id = ''SLS-ROL'' then ''Ronald'' else r.name end, r.username'
  );
end;
$migration$;

update public.fade_sales
set name = 'Ronald'
where id = 'SLS-ROL' and name = 'Roland';

commit;
