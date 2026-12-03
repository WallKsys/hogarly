begin;
select plan(62);
select tests.seed_home();
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000d1', 'Dani@Example.test', now()),
  ('00000000-0000-0000-0000-0000000000d2', 'eva@example.test', now()),
  ('00000000-0000-0000-0000-0000000000d3', 'sin-confirmar@example.test', now());
do $$ begin
  perform tests.google(u.id, u.email not like 'sin-%') from auth.users u where u.id::text like '00000000-0000-0000-0000-0000000000%';
end $$;
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
create function pg_temp.u(k text) returns uuid language sql immutable as $$select ('00000000-0000-0000-0000-0000000000' || k)::uuid$$;
create temp table inv (k text, id uuid);
grant all on inv to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Crear
select tests.as_anon();
select throws_ok($$select public.create_invitation('x@example.test', 'member', null)$$, '42501', null, 'anónimo no invita');
select throws_ok($$select * from public.preview_invitation()$$, '42501', null, 'ni mira invitaciones');
select tests.as_user(pg_temp.u('b1'));
select throws_ok($$select public.create_invitation('x@example.test', 'member', null)$$, '42501', null, 'un miembro común no invita');
select tests.as_user(pg_temp.u('a1'));
select throws_ok($$select public.create_invitation('no-es-un-email', 'member', null)$$, '23514', null, 'email inválido');
select lives_ok($$insert into inv select 'dani', public.create_invitation('  DANI@example.test ', 'member', pg_temp.m('1d'))$$, 'invita a Dani a reclamar a Abuela');
select is((select email from public.household_invitations), 'dani@example.test', 'el email queda normalizado');
select throws_ok($$select public.create_invitation('dani@example.test', 'member', null)$$, '23505', null, 'no hay dos pendientes para el mismo email');
select throws_ok($$select public.create_invitation('y@example.test', 'member', pg_temp.m('1b'))$$, '23514', null, 'un perfil conectado no se reclama');
select throws_ok($$select public.create_invitation('y@example.test', 'member', pg_temp.m('1e'))$$, '23514', null, 'ni el fondo');
select throws_ok($$select public.create_invitation('y@example.test', 'member', pg_temp.m('2f'))$$, 'P0002', null, 'uno de otro hogar no existe');
select throws_ok($$select public.create_invitation('beto@example.test', 'member', null)$$, '23505', null, 'quien ya es miembro no se invita');

-- Mirar
select tests.as_user(pg_temp.u('d2'));
select is((select count(*) from public.preview_invitation()), 0::bigint, 'otro email no ve nada');
select throws_ok($$select public.accept_invitation((select id from inv where k = 'dani'))$$, 'P0002', null, 'ni puede aceptarla');
select throws_ok($$select public.accept_invitation(gen_random_uuid())$$, 'P0002', null, 'lo mismo que una que no existe');
select tests.as_user(null);
select throws_ok($$select * from public.preview_invitation()$$, '28000', null, 'sin sesión no se miran');
select throws_ok($$select public.accept_invitation((select id from inv where k = 'dani'))$$, '28000', null, 'ni se aceptan');
select tests.as_user(pg_temp.u('d1'));
select is((select household_name || '/' || invited_by from public.preview_invitation()), 'Casa/Ana', 'Dani ve quién la invita y a qué hogar');

-- Anular y vencer
select tests.as_user(pg_temp.u('b1'));
select throws_ok($$select public.revoke_invitation((select id from inv where k = 'dani'))$$, '42501', null, 'un miembro común no anula');
select tests.as_user(pg_temp.u('f1'));
select throws_ok($$select public.revoke_invitation((select id from inv where k = 'dani'))$$, 'P0002', null, 'ni un administrador de otro hogar');
select tests.as_user(pg_temp.u('a1'));
select lives_ok($$select public.revoke_invitation((select id from inv where k = 'dani'))$$, 'Ana la anula');
select throws_ok($$select public.revoke_invitation((select id from inv where k = 'dani'))$$, 'P0002', null, 'una vez');
select tests.as_user(pg_temp.u('d1'));
select is((select count(*) from public.preview_invitation()), 0::bigint, 'anulada no se ve');
select throws_ok($$select public.accept_invitation((select id from inv where k = 'dani'))$$, 'P0002', null, 'ni se acepta');
select tests.as_user(pg_temp.u('a1'));
insert into inv select 'vencida', public.create_invitation('dani@example.test', 'member', null);
select tests.as_owner();
update public.household_invitations set expires_at = now() - interval '1 minute' where id = (select id from inv where k = 'vencida');
select tests.as_user(pg_temp.u('d1'));
select is((select count(*) from public.preview_invitation()), 0::bigint, 'vencida no se ve');
select throws_ok($$select public.accept_invitation((select id from inv where k = 'vencida'))$$, 'P0002', null, 'ni se acepta');
select tests.as_user(pg_temp.u('a1'));
select lives_ok($$insert into inv select 'dani2', public.create_invitation('dani@example.test', 'member', pg_temp.m('1d'))$$, 'si venció, se puede invitar de nuevo');
select ok((select revoked_at is not null from public.household_invitations where id = (select id from inv where k = 'vencida')), 'y la vencida queda anulada');

-- Aceptar reclamando un perfil
select tests.as_owner();
update public.households set default_visibility = 'private' where id = pg_temp.m('10');
do $$ begin perform tests.google(pg_temp.u('d1'), false); end $$;
select tests.as_user(pg_temp.u('d1'));
select throws_ok($$select public.accept_invitation((select id from inv where k = 'dani2'))$$, 'P0002', null, 'sin email confirmado no se acepta');
select tests.as_owner();
do $$ begin perform tests.google(pg_temp.u('d1')); end $$;
select tests.as_user(pg_temp.u('d1'));
select lives_ok($$select tests.run($q$select public.accept_invitation((select id from inv where k = 'dani2'))$q$)$$, 'Dani acepta');
select ok((select guardian_member_id is null from public.household_members where id = pg_temp.m('1d')), 'el perfil de Abuela ya no tiene responsable');
select is((select user_id || '/' || visibility || '/' || display_name || '/' || role from public.household_members where id = pg_temp.m('1d')),
          pg_temp.u('d1') || '/private/Abuela/member', 'es el mismo perfil, con su usuario y la visibilidad inicial del hogar');
select throws_ok($$select public.accept_invitation((select id from inv where k = 'dani2'))$$, '23505', null, 'ya tiene hogar');
select tests.as_user(pg_temp.u('d3'));
select is((select count(*) from public.preview_invitation()), 0::bigint, 'un email sin confirmar no ve nada');

-- El email que vale es el de Google, no el de la cuenta
select tests.as_user(pg_temp.u('a1'));
insert into inv select 'ajena', public.create_invitation('ajena@example.test', 'member', null);
select tests.as_owner();
update auth.users set email = 'ajena@example.test' where id = pg_temp.u('d2');
insert into auth.identities (provider_id, user_id, provider, identity_data)
values ('mail-d2', pg_temp.u('d2'), 'email', '{"sub":"mail-d2","email":"ajena@example.test","email_verified":true}');
select tests.as_user(pg_temp.u('d2'));
select is((select count(*) from public.preview_invitation()), 0::bigint, 'cambiar el email de la cuenta no abre una invitación ajena');
select throws_ok($$select public.accept_invitation((select id from inv where k = 'ajena'))$$, 'P0002', null, 'ni deja aceptarla');
select tests.as_owner();
update auth.users set email = 'eva@example.test' where id = pg_temp.u('d2');
delete from auth.identities where provider_id = 'mail-d2';

-- Un perfil tiene una sola invitación pendiente
-- Nene se suma como lo hace addUnconnectedMember de `api`.
select tests.as_api(pg_temp.u('a1'));
with nene as (insert into public.household_members (household_id, guardian_member_id, display_name)
              values (pg_temp.m('10'), pg_temp.m('1a'), 'Nene') returning id)
insert into inv select 'nene', id from nene;
select tests.as_user(pg_temp.u('a1'));
insert into inv select 'mal', public.create_invitation('mal@example.test', 'member', (select id from inv where k = 'nene'));
select lives_ok($$insert into inv select 'bien', public.create_invitation('bien@example.test', 'member', (select id from inv where k = 'nene'))$$, 'se corrige el email de quien reclama a Nene');
select ok((select revoked_at is not null from public.household_invitations where id = (select id from inv where k = 'mal')), 'y la anterior queda anulada');
select ok((select revoked_at is null from public.household_invitations where id = (select id from inv where k = 'ajena')), 'sin tocar las demás');
select tests.as_owner();
delete from public.household_invitations where id in (select id from inv where k in ('mal', 'bien'));
delete from public.household_members where id = (select id from inv where k = 'nene');

-- Aceptar sin reclamar, como administrador
select tests.as_user(pg_temp.u('a1'));
insert into inv select 'eva', public.create_invitation('eva@example.test', 'admin', null);
select tests.as_user(pg_temp.u('d2'));
select lives_ok($$select tests.run($q$select public.accept_invitation((select id from inv where k = 'eva'))$q$)$$, 'Eva entra');
select is((select role || '/' || split_weight || '/' || visibility || '/' || display_name from public.household_members where user_id = pg_temp.u('d2')),
          'admin/1.00/private/eva', 'como administradora, participa en partes iguales y su nombre inicial sale del email');
select tests.as_user(pg_temp.u('a1'));
insert into inv select 'zoe', public.create_invitation('zoe@example.test', 'member', null);
select tests.as_user(pg_temp.u('f1'));
select throws_ok($$select public.accept_invitation((select id from inv where k = 'zoe'))$$, '23505', null, 'Zoe ya tiene hogar: primero sale del suyo');
select is((select household_name from public.preview_invitation()), 'Casa', 'pero ve la invitación');

-- Salir: único registrado
select throws_ok($$select public.leave_household('otra cosa', '{}', false)$$, '22023', null, 'con el nombre mal escrito no se borra nada');
select throws_ok($$select public.leave_household(null, '{}', false)$$, '22023', null, 'ni sin nombre');
select is((select count(*) from public.households), 1::bigint, 'sigue su hogar');
select lives_ok($$select tests.run($q$select public.leave_household('Otra', '{}', false)$q$)$$, 'bien escrito, sale');
select tests.as_owner();
select is((select string_agg(name, ',') from public.households where id in (pg_temp.m('10'), pg_temp.m('20'))), 'Casa', 'su hogar se borró y el otro no');
select tests.as_user(pg_temp.u('f1'));
select lives_ok($$select tests.run($q$select public.accept_invitation((select id from inv where k = 'zoe'))$q$)$$, 'y ahora entra al de Ana');

-- Salir: miembro común
select tests.as_user(pg_temp.u('d1'));
select throws_ok($$select public.leave_household(null, array[pg_temp.m('1d')], false)$$, '42501', null, 'un miembro común no nombra administradores');
select lives_ok($$select tests.run($q$select public.leave_household(null, '{}', false)$q$)$$, 'Dani sale');
select throws_ok($$select public.accept_invitation((select id from inv where k = 'dani2'))$$, 'P0002', null, 'y su invitación ya usada no sirve');

-- Salir: sucesión. Administran Ana y Eva. Hay otro hogar, de Tito.
select tests.as_owner();
insert into auth.users (id, email) values (pg_temp.u('e1'), 'tito@example.test');
insert into public.households (id, name, currency_code, currency_exponent, time_zone, period_rule)
values (pg_temp.m('30'), 'Tercera', 'ARS', 2, 'America/Argentina/Buenos_Aires', '{"kind":"day_of_month","day":1}');
insert into public.household_members (id, household_id, user_id, display_name, role) values (pg_temp.m('3f'), pg_temp.m('30'), pg_temp.u('e1'), 'Tito', 'admin');
select tests.as_user(pg_temp.u('d2'));
select lives_ok($$select tests.run($q$select public.leave_household(null, '{}', false)$q$)$$, 'Eva sale: queda Ana');
select tests.as_user(pg_temp.u('a1'));
-- Antes, Ana deja de tener a alguien a cargo: solo el fondo.
select tests.as_api(pg_temp.u('a1'));
select lives_ok($$update public.household_members set guardian_member_id = pg_temp.m('1b') where id = pg_temp.m('1e')$$, 'el fondo pasa a Beto (updateMember de api)');
select tests.as_user(pg_temp.u('a1'));
select throws_ok($$select public.leave_household(null, '{}', false)$$, '23514', null, 'la única administradora necesita nombrar sucesor');
select throws_ok($$select public.leave_household(null, array[pg_temp.m('1e')], false)$$, '23514', null, 'el fondo no puede ser');
select throws_ok($$select public.leave_household(null, array[pg_temp.m('3f')], false)$$, 'P0002', null, 'ni alguien de otro hogar');
select throws_ok($$select public.leave_household(null, array[pg_temp.m('1a')], false)$$, '23514', null, 'ni ella misma');
select tests.as_owner();
insert into public.payment_methods (household_id, name, payer_member_id) values (pg_temp.m('10'), 'De Ana', pg_temp.m('1a'));
select tests.as_user(pg_temp.u('a1'));
select throws_ok($$select public.leave_household(null, array[pg_temp.m('1b')], false)$$, '23514', null, 'con recursos y sin confirmar, no sale');
select is((select string_agg(display_name, ',') from public.household_members where role = 'admin' and status = 'active'), 'Ana', 'y nadie cambió de rol');
select lives_ok($$select tests.run($q$select public.leave_household(null, array[pg_temp.m('1b'), pg_temp.m('1c')], true)$q$)$$, 'con dos sucesores y confirmado, sale');
select is((select count(*) from public.households), 0::bigint, 'y pierde el acceso');
select tests.as_owner();
select is((select string_agg(display_name, ',' order by display_name) from public.household_members where household_id = pg_temp.m('10') and role = 'admin' and status = 'active'),
          'Beto,Caro', 'quedan los dos como administradores');

select * from finish();
rollback;
