-- Miembros y reparto pasaron a `api`: las reglas están en TypeScript. Acá queda la red de la base,
-- que vale aunque una operación no las controle, y los límites de lo que escribe hogarly_api.
begin;
select plan(21);
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
create function pg_temp.version() returns integer language sql as $$select split_version from public.households where id = pg_temp.m('10')$$;
grant execute on all functions in schema pg_temp to hogarly_api;

-- Al menos un administrador activo, al confirmar.
select tests.as_api('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select tests.run($q$update public.household_members set role = 'member' where id = pg_temp.m('1a')$q$)$$,
  '23514', null, 'quitarle el rol a la única administradora falla al confirmar');
select throws_ok($$select tests.run($q$update public.household_members set status = 'inactive', left_at = now() where id = pg_temp.m('1a')$q$)$$,
  '23514', null, 'y sacarla del hogar también');
select lives_ok($$select tests.run($q$update public.household_members set role = 'admin' where id = pg_temp.m('1b');
  update public.household_members set role = 'member' where id = pg_temp.m('1a')$q$)$$, 'pasarle el rol a otro, en la misma transacción, vale');
select tests.as_owner();
select lives_ok($$select tests.run($q$delete from public.households where id = pg_temp.m('20')$q$)$$, 'borrar un hogar entero no choca con la regla');

-- La versión del reparto sube con el reparto y nada más.
select tests.as_api('00000000-0000-0000-0000-0000000000b1');
select is(pg_temp.version(), 1, 'empieza en 1');
update public.households set name = 'Casa nueva' where id = pg_temp.m('10');
select is(pg_temp.version(), 1, 'cambiar el nombre no la cambia');
update public.household_members set split_weight = 1 where id = pg_temp.m('1a');
select is(pg_temp.version(), 1, 'escribir la misma parte tampoco');
update public.household_members set split_weight = 0 where id = pg_temp.m('1c');
select is(pg_temp.version(), 2, 'cambiar una parte la sube');
update public.households set split_basis = 'percentage' where id = pg_temp.m('10');
select is(pg_temp.version(), 3, 'cambiar la forma de repartir también');
select throws_ok($$update public.households set split_version = 9 where id = pg_temp.m('10')$$, '42501', null, 'nadie la escribe a mano');
select tests.as_owner();
update public.households set split_basis = 'equal' where id = pg_temp.m('10');
update public.household_members set split_weight = 1 where id = pg_temp.m('1c');
delete from public.household_members where id = pg_temp.m('1e');

-- Lo que escribe hogarly_api: su hogar, nunca otro, ni la privacidad de otro miembro.
insert into public.households (id, name, currency_code, currency_exponent, time_zone, period_rule)
values (pg_temp.m('20'), 'Otra', 'ARS', 2, 'UTC', '{"kind":"day_of_month","day":1}');
insert into public.household_members (id, household_id, user_id, display_name, role)
values (pg_temp.m('2f'), pg_temp.m('20'), '00000000-0000-0000-0000-0000000000f1', 'Zoe', 'admin');
insert into public.payment_methods (id, household_id, name) values (pg_temp.m('db'), pg_temp.m('20'), 'Ajeno');
insert into public.payment_cards (id, household_id, payment_method_id, holder_member_id)
values (pg_temp.m('e1'), pg_temp.m('10'), pg_temp.m('da'), pg_temp.m('1b'));
insert into public.household_invitations (id, household_id, email, member_id, created_by_member_id)
values (pg_temp.m('f1'), pg_temp.m('10'), 'abu@example.test', pg_temp.m('1d'), pg_temp.m('1a'));

select tests.as_api('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$update public.household_members set display_name = 'Abu', guardian_member_id = pg_temp.m('1c') where id = pg_temp.m('1d')$$,
  'cambia a otro miembro de su hogar');
select lives_ok($$insert into public.household_members (household_id, kind, display_name, guardian_member_id, split_weight)
  values (pg_temp.m('10'), 'fund', 'Pozo', pg_temp.m('1a'), 0)$$, 'suma un fondo');
select throws_ok($$update public.household_members set visibility = 'open' where id = pg_temp.m('1b')$$,
  '42501', null, 'pero no la privacidad de otro');
select throws_ok($$update public.household_members set notifications_enabled = false where id = pg_temp.m('1b')$$,
  '42501', null, 'ni sus avisos');
update public.household_members set display_name = 'Intrusa' where id = pg_temp.m('2f');
update public.payment_methods set archived_at = now() where id in (pg_temp.m('da'), pg_temp.m('db'));
update public.payment_cards set archived_at = now() where id = pg_temp.m('e1');
update public.household_invitations set revoked_at = now() where id = pg_temp.m('f1');

select tests.as_owner();
select is((select display_name || guardian_member_id from public.household_members where id = pg_temp.m('1d')), 'Abu' || pg_temp.m('1c'), 'quedó');
select is((select display_name from public.household_members where id = pg_temp.m('2f')), 'Zoe', 'otro hogar no se toca');
select is((select string_agg(left(id::text, 2), ',' order by id) from public.payment_methods where archived_at is not null), 'da',
  'archiva un medio de su hogar y no uno ajeno');
select ok((select archived_at is not null from public.payment_cards where id = pg_temp.m('e1')), 'y una tarjeta');
select ok((select revoked_at is not null from public.household_invitations where id = pg_temp.m('f1')), 'y anula una invitación');

-- Un miembro común, como la función: lee las invitaciones de su hogar para anularlas al salir.
select tests.as_api('00000000-0000-0000-0000-0000000000c1');
select is((select count(*) from public.household_invitations), 1::bigint, 'la función ve las invitaciones de su hogar');
select tests.as_user('00000000-0000-0000-0000-0000000000c1');
select is((select count(*) from public.household_invitations), 0::bigint, 'la app de un miembro común, no');

select * from finish();
rollback;
