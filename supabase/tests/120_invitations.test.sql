-- Crear, anular y aceptar invitaciones pasaron a `api` (supabase/functions/api/ops/invitations.test.ts)
-- y sus políticas están en 240_invitations_and_exit. Acá queda preview_invitation, que sigue en SQL:
-- quien todavía no es miembro ve quién lo invita y a qué hogar.
begin;
select plan(11);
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
create function pg_temp.invite(p_email text) returns uuid language sql as $$
  insert into public.household_invitations (household_id, email, created_by_member_id)
  values (pg_temp.m('10'), p_email, pg_temp.m('1a')) returning id $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.invite('dani@example.test');
select pg_temp.invite('sin-confirmar@example.test');

select tests.as_anon();
select throws_ok($$select * from public.preview_invitation()$$, '42501', null, 'anónimo no mira invitaciones');
select tests.as_user(null);
select throws_ok($$select * from public.preview_invitation()$$, '28000', null, 'sin sesión tampoco');
select tests.as_user(pg_temp.u('d2'));
select is((select count(*) from public.preview_invitation()), 0::bigint, 'otro email no ve nada');
select tests.as_user(pg_temp.u('d3'));
select is((select count(*) from public.preview_invitation()), 0::bigint, 'un email sin confirmar no ve nada');
select tests.as_user(pg_temp.u('d1'));
select is((select household_name || '/' || invited_by from public.preview_invitation()), 'Casa/Ana', 'Dani ve quién la invita y a qué hogar');

-- Anulada, vencida o usada, no se ve.
select tests.as_owner();
update public.household_invitations set revoked_at = now() where email = 'dani@example.test';
select tests.as_user(pg_temp.u('d1'));
select is((select count(*) from public.preview_invitation()), 0::bigint, 'anulada no se ve');
select tests.as_owner();
select pg_temp.invite('dani@example.test');
update public.household_invitations set expires_at = now() - interval '1 minute' where email = 'dani@example.test' and revoked_at is null;
select tests.as_user(pg_temp.u('d1'));
select is((select count(*) from public.preview_invitation()), 0::bigint, 'vencida no se ve');
select tests.as_owner();
update public.household_invitations set accepted_at = now() where email = 'dani@example.test' and revoked_at is null;
select tests.as_user(pg_temp.u('d1'));
select is((select count(*) from public.preview_invitation()), 0::bigint, 'usada no se ve');

-- El email que vale es el de Google, no el de la cuenta.
select tests.as_owner();
select pg_temp.invite('ajena@example.test');
update auth.users set email = 'ajena@example.test' where id = pg_temp.u('d2');
insert into auth.identities (provider_id, user_id, provider, identity_data)
values ('mail-d2', pg_temp.u('d2'), 'email', '{"sub":"mail-d2","email":"ajena@example.test","email_verified":true}');
select tests.as_user(pg_temp.u('d2'));
select is((select count(*) from public.preview_invitation()), 0::bigint, 'cambiar el email de la cuenta no abre una invitación ajena');

-- Con hogar, igual la ve: para entrar primero sale del suyo.
select tests.as_owner();
do $$ begin perform tests.google(pg_temp.u('f1')); end $$;
select pg_temp.invite('zoe@example.test');
select tests.as_user(pg_temp.u('f1'));
select is((select household_name from public.preview_invitation()), 'Casa', 'Zoe, con hogar, ve la invitación');
select tests.as_owner();
update public.household_invitations set revoked_at = now() where email = 'zoe@example.test';
select tests.as_user(pg_temp.u('f1'));
select is((select count(*) from public.preview_invitation()), 0::bigint, 'y anulada ya no');

select * from finish();
rollback;
