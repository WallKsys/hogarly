-- Invitaciones y salida pasaron a `api`: las reglas están en TypeScript. Acá quedan las políticas
-- angostas de quien todavía no es miembro, probadas sin la operación: solo ve sus invitaciones
-- vigentes, entra solo con una de ellas (a ese hogar y con ese rol), reclama solo el perfil que
-- nombra y la marca aceptada ya dentro del hogar. Y lo que escribe un miembro: invitar si
-- administra (la base pone quién) y borrar su hogar solo si es el único registrado.
begin;
select plan(37);
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
create function pg_temp.u(k text) returns uuid language sql immutable as $$select ('00000000-0000-0000-0000-0000000000' || k)::uuid$$;
-- Reclamar un perfil como lo hace acceptInvitation; devuelve cuántas filas cambió.
create function pg_temp.claim(p_member uuid, p_role public.member_role, p_guardian uuid default null) returns int language plpgsql as $$
declare n int;
begin
  update public.household_members set user_id = auth.uid(), guardian_member_id = p_guardian, role = p_role where id = p_member;
  get diagnostics n = row_count;
  return n;
end $$;
create function pg_temp.join(p_household uuid, p_role public.member_role, p_user uuid default null, p_guardian uuid default null)
returns void language sql as $$
  insert into public.household_members (household_id, user_id, display_name, role, guardian_member_id)
  values (p_household, coalesce(p_user, auth.uid()), 'Nueva', p_role, p_guardian);
$$;
-- Cuántas filas cambia una sentencia (las que la política no deja tocar, no cuentan).
create function pg_temp.changed(p_sql text) returns int language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on all functions in schema pg_temp to hogarly_api;

insert into auth.users (id, email) values (pg_temp.u('d1'), 'dani@example.test'), (pg_temp.u('d2'), 'eva@example.test');
do $$ begin perform tests.google(pg_temp.u('d1')); perform tests.google(pg_temp.u('d2')); perform tests.google(pg_temp.u('f1')); end $$;
insert into public.household_invitations (id, household_id, email, member_id, role, created_by_member_id) values
  (pg_temp.m('a1'), pg_temp.m('10'), 'dani@example.test', pg_temp.m('1d'), 'member', pg_temp.m('1a')),
  (pg_temp.m('a2'), pg_temp.m('10'), 'eva@example.test', null, 'member', pg_temp.m('1a')),
  (pg_temp.m('a3'), pg_temp.m('10'), 'zoe@example.test', null, 'member', pg_temp.m('1a')),
  (pg_temp.m('a4'), pg_temp.m('10'), 'otra@example.test', null, 'admin', pg_temp.m('1a'));

-- Sin hogar: solo lo suyo.
select tests.as_api(pg_temp.u('d1'));
select is((select string_agg(id::text, ',') from public.household_invitations), pg_temp.m('a1')::text, 'Dani ve solo su invitación');
select is((select string_agg(name, ',') from public.households), 'Casa', 'y el hogar al que la invitaron, no otro');
select lives_ok($$select 1 from public.households for update$$, 'lo puede bloquear para entrar');
select throws_ok($$update public.households set name = 'Mía'$$, '42501', null, 'pero no cambiarlo');
select is((select string_agg(display_name, ',') from public.household_members), 'Abuela', 'de los miembros, ve solo el perfil que reclama');
select throws_ok($$select pg_temp.join(pg_temp.m('10'), 'member')$$, '42501', null, 'su invitación es para reclamar: no entra como alguien nuevo');
select is(pg_temp.claim(pg_temp.m('1b'), 'member'), 0, 'no reclama un perfil que la invitación no nombra');
select is(pg_temp.claim(pg_temp.m('1e'), 'member'), 0, 'ni el fondo');
select throws_ok($$select pg_temp.claim(pg_temp.m('1d'), 'admin')$$, '42501', null, 'ni el suyo con otro rol');
select throws_ok($$select pg_temp.claim(pg_temp.m('1d'), 'member', pg_temp.m('1a'))$$, '42501', null, 'ni dejándole un responsable');
select throws_ok($$update public.household_invitations set accepted_at = now() where id = pg_temp.m('a1')$$,
  '42501', null, 'no la marca aceptada antes de entrar');
select throws_ok($$update public.household_invitations set revoked_at = now() where id = pg_temp.m('a1')$$, '42501', null, 'ni la anula');

select tests.as_api(pg_temp.u('d2'));
select throws_ok($$select pg_temp.join(pg_temp.m('10'), 'admin')$$, '42501', null, 'Eva no entra con otro rol');
select throws_ok($$select pg_temp.join(pg_temp.m('20'), 'member')$$, '42501', null, 'ni a otro hogar');
select throws_ok($$select pg_temp.join(pg_temp.m('10'), 'member', pg_temp.u('d1'))$$, '42501', null, 'ni pone a otra persona');
select throws_ok($$select pg_temp.join(pg_temp.m('10'), 'member', null, pg_temp.m('1a'))$$, '42501', null, 'ni entra con responsable');
select is(pg_temp.claim(pg_temp.m('1d'), 'member'), 0, 'ni reclama el perfil de la invitación de Dani');
select tests.as_owner();
update public.household_invitations set expires_at = now() - interval '1 minute' where id = pg_temp.m('a2');
select tests.as_api(pg_temp.u('d2'));
select is((select count(*) from public.household_invitations), 0::bigint, 'vencida, no la ve');
select throws_ok($$select pg_temp.join(pg_temp.m('10'), 'member')$$, '42501', null, 'ni entra con ella');
select tests.as_owner();
update public.household_invitations set expires_at = now() + interval '7 days' where id = pg_temp.m('a2');

-- Con hogar, las políticas de quien está por entrar no valen.
select tests.as_api(pg_temp.u('f1'));
select is((select count(*) from public.household_invitations where id = pg_temp.m('a3')), 0::bigint, 'Zoe, con hogar, no ve su invitación a Casa');
select throws_ok($$select pg_temp.join(pg_temp.m('10'), 'member')$$, '42501', null, 'ni entra con ella');

-- El usuario de un perfil lo pone solo quien lo reclama con su invitación.
select tests.as_api(pg_temp.u('a1'));
select throws_ok($$update public.household_members set user_id = auth.uid() where id = pg_temp.m('1d')$$,
  '42501', null, 'una administradora no le pone un usuario a un perfil');

-- Entrar: Eva como alguien nuevo, Dani reclamando a Abuela; recién adentro la marcan aceptada.
select tests.as_api(pg_temp.u('d2'));
select lives_ok($$select pg_temp.join(pg_temp.m('10'), 'member')$$, 'Eva entra con su invitación');
select lives_ok($$update public.household_invitations set accepted_at = now() where id = pg_temp.m('a2')$$, 'y ya adentro la marca aceptada');
select tests.as_api(pg_temp.u('d1'));
select is(pg_temp.claim(pg_temp.m('1d'), 'member'), 1, 'Dani reclama a Abuela');
select lives_ok($$update public.household_invitations set accepted_at = now() where id = pg_temp.m('a1')$$, 'y la marca aceptada');
select tests.as_owner();
select is((select user_id || '/' || coalesce(guardian_member_id::text, '-') from public.household_members where id = pg_temp.m('1d')),
  pg_temp.u('d1') || '/-', 'Abuela es de Dani, sin responsable');

-- Invitar: si administra, en su hogar; quién invitó lo pone la base.
select tests.as_api(pg_temp.u('a1'));
select lives_ok($$insert into public.household_invitations (household_id, email) values (pg_temp.m('10'), 'nueva@example.test')$$, 'Ana invita');
select is((select created_by_member_id from public.household_invitations where email = 'nueva@example.test'), pg_temp.m('1a'), 'y la base pone que fue ella');
select throws_ok($$insert into public.household_invitations (household_id, email, created_by_member_id) values (pg_temp.m('10'), 'x@example.test', pg_temp.m('1b'))$$,
  '42501', null, 'no se puede decir que invitó otro');
select tests.as_api(pg_temp.u('b1'));
select throws_ok($$insert into public.household_invitations (household_id, email) values (pg_temp.m('10'), 'x@example.test')$$,
  '42501', null, 'un miembro común no invita');

-- Anular es solo para las sin usar, y aceptar solo pone la marca: la de Eva ya está aceptada.
select tests.as_api(pg_temp.u('a1'));
select is(pg_temp.changed($$update public.household_invitations set revoked_at = now() where id = pg_temp.m('a2')$$), 0,
  'Ana no anula una invitación ya aceptada');
select is(pg_temp.changed($$update public.household_invitations set accepted_at = null where id = pg_temp.m('a2')$$), 0,
  'ni le borra la marca de aceptada');
select throws_ok($$update public.household_invitations set accepted_at = now() where email = 'nueva@example.test'$$,
  '42501', null, 'ni marca aceptada una pendiente');
select is(pg_temp.changed($$update public.household_invitations set revoked_at = now() where email = 'nueva@example.test'$$), 1,
  'una pendiente sí la anula');
select tests.as_api(pg_temp.u('d2'));
select is(pg_temp.changed($$update public.household_invitations set accepted_at = null where id = pg_temp.m('a2')$$), 0,
  'Eva tampoco le borra la marca a la suya');

-- Borrar el hogar: solo el único registrado.
select tests.as_api(pg_temp.u('a1'));
delete from public.households;
select tests.as_api(pg_temp.u('f1'));
delete from public.households;
select tests.as_owner();
select is((select string_agg(name, ',' order by name) from public.households where id in (pg_temp.m('10'), pg_temp.m('20'))), 'Casa', 'Zoe, única registrada, borró el suyo; Ana, con otros registrados, no');

select * from finish();
rollback;
