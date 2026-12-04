-- La versión del reparto también sube cuando cambia quiénes están: así un reparto abierto de antes
-- da `stale` y no un error de integrantes.
begin;
select plan(5);
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
create function pg_temp.version() returns integer language sql as $$select split_version from public.households where id = pg_temp.m('10')$$;
delete from public.household_members where id = pg_temp.m('1e');

select is(pg_temp.version(), 1, 'empieza en 1');
insert into public.household_members (household_id, display_name, guardian_member_id, split_weight)
values (pg_temp.m('10'), 'Nueva', pg_temp.m('1a'), 0);
select is(pg_temp.version(), 2, 'sumar a alguien la sube');
insert into public.household_members (id, household_id, kind, display_name, guardian_member_id, split_weight)
values (pg_temp.m('1e'), pg_temp.m('10'), 'fund', 'Pozo', pg_temp.m('1a'), 0);
select is(pg_temp.version(), 3, 'sumar el fondo también');
update public.household_members set status = 'inactive', left_at = now() where id = pg_temp.m('1e');
select is(pg_temp.version(), 4, 'sacar a alguien, aunque no cambie su parte');
update public.household_members set status = 'active', left_at = null, display_name = 'Fondo' where id = pg_temp.m('1e');
update public.household_members set display_name = 'Otro nombre' where id = pg_temp.m('1e');
select is(pg_temp.version(), 5, 'volver a sumarlo la sube; cambiar el nombre no');

select * from finish();
rollback;
