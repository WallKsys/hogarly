begin;
select plan(26);
-- Los cinco hogares, como los dejan las operaciones de `api` (la tarea 8 los arma con ellas):
-- tests.create_household deja lo mismo que createHousehold; lo demás se escribe como hogarly_api,
-- con sus políticas.
create function pg_temp.u(n int) returns uuid language sql immutable as $$select ('f1e00000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid$$;
create function pg_temp.me() returns uuid language sql stable as $$select id from public.household_members where user_id = (select auth.uid()) and status = 'active'$$;
create function pg_temp.member(n int) returns uuid language sql stable as $$select id from public.household_members where user_id = pg_temp.u(n) and status = 'active'$$;
create function pg_temp.crear(p_name text, basis public.split_basis default 'equal', mine numeric default 1, others jsonb default '[]',
  rule jsonb default '{"kind":"day_of_month","day":25}', vis public.visibility default 'open') returns uuid language sql as $$
  select tests.create_household(p_name, rule, vis, basis, p_name, mine, others, array['Comida', 'Otros'])
$$;
-- El período de la fecha, corrido `off`, creando hacia adelante los que falten (regla: día 25).
create function pg_temp.periodo(d date, off int) returns uuid language plpgsql as $$
declare
  hh     uuid := private.my_household_id();
  target int;
  prev   record;
begin
  loop
    select seq into target from public.billing_cycles where household_id = hh and d between starts_on and ends_on;
    if target is not null and exists (select 1 from public.billing_cycles where household_id = hh and seq = target + off) then
      return (select id from public.billing_cycles where household_id = hh and seq = target + off);
    end if;
    select seq, ends_on into prev from public.billing_cycles where household_id = hh order by seq desc limit 1;
    insert into public.billing_cycles (household_id, seq, starts_on, ends_on)
    values (hh, prev.seq + 1, prev.ends_on + 1, (prev.ends_on + 1 + interval '1 month')::date - 1);
  end loop;
end $$;
-- Como savePaymentMethod: una cuenta con cierre y su primer resumen en el período elegido (el
-- vencimiento exacto no importa acá).
create function pg_temp.cuenta(p_name text, payer uuid, mode public.split_mode default 'household_rule', off smallint default 0)
returns uuid language plpgsql as $$
declare
  me   uuid := auth.uid();
  v_id uuid;
begin
  perform tests.as_api(me);
  insert into public.payment_methods (household_id, name, payer_member_id, default_split_mode, allows_installments, closing_rule, due_rule)
  values (private.my_household_id(), p_name, payer, mode, true, '{"kind":"week_of_month","week":"3","weekday":4}',
          '{"kind":"week_of_month","week":"1","weekday":3}')
  returning id into v_id;
  insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
  values (private.my_household_id(), v_id, pg_temp.periodo(current_date + 3, off), current_date + 3, current_date + 13);
  perform tests.as_user(me);
  return v_id;
end $$;
-- Como createInvitation: quien administra invita; quién invitó lo pone la base.
create function pg_temp.invitar(n int, p_role public.member_role) returns void language plpgsql as $$
declare me uuid := auth.uid();
begin
  perform tests.as_api(me);
  insert into public.household_invitations (household_id, email, role) values (private.my_household_id(), 'cinco' || n || '@example.test', p_role);
  perform tests.as_user(me);
end $$;
-- Como acceptInvitation: sin hogar, bloquea el de su invitación, entra con su rol y la marca usada.
create function pg_temp.entrar(n int) returns void language plpgsql as $$
declare inv public.household_invitations;
begin
  perform tests.as_api(pg_temp.u(n));
  select * into inv from public.household_invitations;
  perform 1 from public.households where id = inv.household_id for update;
  insert into public.household_members (household_id, user_id, display_name, role, visibility, split_weight)
  select inv.household_id, auth.uid(), 'cinco' || n, inv.role, h.default_visibility, case h.split_basis when 'percentage' then 0 else 1 end
    from public.households h where h.id = inv.household_id;
  update public.household_invitations set accepted_at = now() where id = inv.id;
  perform tests.as_user(pg_temp.u(n));
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, hogarly_api;
create temp table r (k text, id uuid);
grant all on r to authenticated;
insert into auth.users (id, email, email_confirmed_at)
select pg_temp.u(n), 'cinco' || n || '@example.test', now() from generate_series(1, 10) n;
do $$ begin perform tests.google(pg_temp.u(n)) from generate_series(1, 10) n; end $$;

-- 1. Pareja con tarjetas y adicionales
select tests.as_user(pg_temp.u(1));
select lives_ok($$select pg_temp.crear('Uno')$$, 'hogar 1: lo crea');
select lives_ok($$select pg_temp.invitar(2, 'member')$$, 'hogar 1: invita');
select lives_ok($$select pg_temp.entrar(2)$$, 'hogar 1: entra la otra persona');
select tests.as_user(pg_temp.u(1));
select lives_ok($$insert into r select 'cuenta', pg_temp.cuenta('Cuenta', pg_temp.me()); insert into r select 'usa', pg_temp.cuenta('De quien la usa', pg_temp.me(), 'assigned_to_member', 1::smallint)$$, 'hogar 1: dos cuentas');
-- Como saveCard.
select tests.as_api(pg_temp.u(1));
select lives_ok($$insert into public.payment_cards (household_id, payment_method_id, holder_member_id, label)
  values (private.my_household_id(), (select id from r where k = 'cuenta'), pg_temp.me(), 'Titular'),
         (private.my_household_id(), (select id from r where k = 'cuenta'), pg_temp.member(2), 'Adicional')$$, 'hogar 1: titular y adicional');
select tests.as_user(pg_temp.u(1));
select is((select string_agg(split_weight::text, ',') from public.household_members), '1.00,1.00', 'hogar 1: partes iguales');
select is((select count(*) || '/' || count(distinct holder_member_id) from public.payment_cards), '2/2', 'hogar 1: cada tarjeta es de alguien');
select is((select string_agg((p.payer_member_id = pg_temp.me())::text || (c.seq), ',' order by c.seq) from public.payment_methods p
             join public.card_statements s on s.payment_method_id = p.id join public.billing_cycles c on c.id = s.cycle_id),
          (select 'true' || min(c.seq) || ',true' || max(c.seq) from public.billing_cycles c join public.card_statements s on s.cycle_id = c.id), 'hogar 1: primer resumen de cada cuenta, en el período elegido');
select is((select max(c.seq) - min(c.seq) from public.billing_cycles c join public.card_statements s on s.cycle_id = c.id), 1, 'hogar 1: uno en el del cierre y otro en el siguiente');

-- 2. Pareja según ingresos
select tests.as_user(pg_temp.u(3));
select lives_ok($$select tests.run($q$select pg_temp.crear('Dos', 'percentage', 100)$q$)$$, 'hogar 2: lo crea con porcentajes, sola');
select lives_ok($$select tests.run($q$select pg_temp.invitar(4, 'admin'); select pg_temp.entrar(4)$q$)$$, 'hogar 2: entra la otra persona');
select tests.as_user(pg_temp.u(4));
-- El reparto ya no es una función SQL: lo cambia `api` (setHouseholdSplit) como hogarly_api.
select tests.as_api(pg_temp.u(4));
select lives_ok($$select tests.run($q$update public.household_members set split_weight = case id when pg_temp.member(3) then 65 else 35 end
  where id in (pg_temp.member(3), pg_temp.member(4))$q$)$$, 'hogar 2: reparten 65/35');
select is((select split_weight from public.household_members where id = pg_temp.member(3)), 65.00::numeric, 'hogar 2: queda 65');

-- 3. Tres roommates
select tests.as_user(pg_temp.u(5));
select lives_ok($$select tests.run($q$select pg_temp.crear('Tres'); select pg_temp.invitar(6, 'member'); select pg_temp.invitar(7, 'member')$q$)$$, 'hogar 3: lo crea e invita a dos');
-- El perfil ya no es una función SQL: lo cambia `api` como hogarly_api con la identidad de quien llama.
select lives_ok($$select tests.run($q$select pg_temp.entrar(6); select pg_temp.entrar(7); select tests.as_api(pg_temp.u(7));
  update public.household_members set display_name = 'Siete', visibility = 'private' where user_id = (select auth.uid())$q$)$$, 'hogar 3: entran y una es privada');
select tests.as_user(pg_temp.u(5));
select tests.as_api(pg_temp.u(5));
select lives_ok($$insert into public.payment_methods (household_id, name, payer_member_id)
  select private.my_household_id(), 'Débito ' || n, pg_temp.member(n) from generate_series(5, 7) n$$, 'hogar 3: cada una con su medio');
select tests.as_user(pg_temp.u(5));
select is((select count(distinct payer_member_id) || '/' || (select count(*) from public.household_members where visibility = 'private') from public.payment_methods), '3/1', 'hogar 3: tres pagadoras, una privada');

-- 4. Familia con cuenta conjunta
select tests.as_user(pg_temp.u(8));
select lives_ok($$select tests.run($q$select pg_temp.crear('Cuatro', others => '[{"display_name":"Hijo","split_weight":0}]'); select pg_temp.invitar(9, 'admin'); select pg_temp.entrar(9)$q$)$$, 'hogar 4: con un hijo sin conexión');
select tests.as_user(pg_temp.u(9));
-- El fondo, como lo crea enableFund de `api`.
select tests.as_api(pg_temp.u(9));
select lives_ok($$with f as (insert into public.household_members (household_id, kind, display_name, guardian_member_id, split_weight)
                              values (private.my_household_id(), 'fund', 'Conjunta', pg_temp.me(), 0) returning id)
                  insert into r select 'fondo', id from f$$, 'hogar 4: activa el fondo');
select tests.as_user(pg_temp.u(9));
select lives_ok($$insert into r select 'tarjeta', pg_temp.cuenta('Tarjeta', (select id from r where k = 'fondo'))$$, 'hogar 4: el fondo paga la tarjeta');
select is((select guardian_member_id from public.household_members where display_name = 'Hijo'), pg_temp.member(8), 'hogar 4: responsable del hijo');
select is((select guardian_member_id from public.household_members where kind = 'fund'), pg_temp.member(9), 'hogar 4: responsable del fondo');
select is((select payer_member_id || '/' || (select count(*) from public.card_statements) from public.payment_methods where name = 'Tarjeta'), (select id from r where k = 'fondo') || '/1', 'hogar 4: pagador y primer resumen');

-- 5. Una persona
select tests.as_user(pg_temp.u(10));
select lives_ok($$select tests.run($q$select pg_temp.crear('Cinco', vis => 'private')$q$)$$, 'hogar 5: se arma sin dividir nada');
select tests.as_api(pg_temp.u(10));
select lives_ok($$update public.households set settlement_enabled = false$$, 'hogar 5: apaga los saldos');
select is((select count(*) || '/' || (select settlement_enabled from public.households) from public.household_members), '1/false', 'hogar 5: un solo miembro, sin saldos');

select * from finish();
rollback;
