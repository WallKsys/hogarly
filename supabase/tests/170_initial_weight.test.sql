begin;
select plan(5);
-- Quien entra por invitación lo hace con la misma parte que alguien agregado sin la app
-- (initialWeight de src/domain/splitChange.ts, que usa addUnconnectedMember).
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
create function pg_temp.u(k text) returns uuid language sql immutable as $$select ('00000000-0000-0000-0000-0000000000' || k)::uuid$$;
create function pg_temp.parte(p_name text) returns numeric language sql security definer as $$
  select split_weight from public.household_members where household_id = pg_temp.m('10') and display_name = p_name $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
insert into auth.users (id, email) values (pg_temp.u('d1'), 'igual@example.test'), (pg_temp.u('d2'), 'porcentaje@example.test');
do $$ begin
  perform tests.google(pg_temp.u('d1'));
  perform tests.google(pg_temp.u('d2'));
end $$;
create function pg_temp.sumar(p_user uuid, p_email text) returns void language plpgsql as $$
begin
  perform tests.as_user(pg_temp.u('a1'));
  perform public.create_invitation(p_email, 'member', null);
  perform tests.as_user(p_user);
  perform public.accept_invitation((select id from public.preview_invitation()));
end $$;

select lives_ok($$select tests.run($q$select pg_temp.sumar(pg_temp.u('d1'), 'igual@example.test')$q$)$$, 'en partes iguales se suma');
select is(pg_temp.parte('igual'), 1.00::numeric, 'y participa');
select tests.as_owner();
update public.household_members set split_weight = case when id = pg_temp.m('1a') then 100 else 0 end where household_id = pg_temp.m('10');
update public.households set split_basis = 'percentage' where id = pg_temp.m('10');
set constraints all immediate;
set constraints all deferred;
select lives_ok($$select tests.run($q$select pg_temp.sumar(pg_temp.u('d2'), 'porcentaje@example.test')$q$)$$, 'con porcentajes se suma');
select is(pg_temp.parte('porcentaje'), 0.00::numeric, 'y entra con 0');
select is(pg_temp.parte('Ana'), 100.00::numeric, 'y los demás no cambian');

select * from finish();
rollback;
