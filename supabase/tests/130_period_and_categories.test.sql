begin;
select plan(7);
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
grant execute on all functions in schema pg_temp to authenticated, anon, hogarly_api;

-- Cambiar la regla del período pasó a `api` (setPeriodRule): sus casos están en
-- src/domain/cycles.test.ts y supabase/functions/api/ops/household.test.ts.

-- Categorías: las guarda `api` (saveCategory, archiveCategory; sus casos en
-- supabase/functions/api/ops/categories.test.ts). Acá, la red de la base aunque la operación se equivoque.
select tests.as_api('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$insert into public.categories (household_id, name) values (pg_temp.m('10'), 'Viajes')$$, '42501', null, 'un miembro común no crea categorías');
select tests.as_api('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$insert into public.categories (household_id, name) values (pg_temp.m('10'), 'Viajes')$$, 'la administradora sí');
select throws_ok($$insert into public.categories (household_id, name) values (pg_temp.m('10'), ' viajes ')$$, '23505', null, 'repetida sin distinguir mayúsculas');
select throws_ok($$insert into public.categories (household_id, name) values (pg_temp.m('20'), 'Viajes')$$, '42501', null, 'ni en otro hogar');
select lives_ok($$update public.categories set archived_at = now() where name = 'Viajes'$$, 'la archiva');
select lives_ok($$insert into public.categories (household_id, name) values (pg_temp.m('10'), 'VIAJES')$$, 'y el nombre queda libre');
select throws_ok($$update public.categories set archived_at = null where name = 'Viajes'$$, '23505', null, 'ya no se puede recuperar con el mismo nombre');

select * from finish();
rollback;
