begin;
select plan(56);
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
create function pg_temp.u(k text) returns uuid language sql immutable as $$select ('00000000-0000-0000-0000-0000000000' || k)::uuid$$;
-- Guarda un medio cambiando lo que interesa.
create function pg_temp.guardar(id uuid default null, name text default 'Visa banco', payer uuid default pg_temp.m('1a'),
  mode public.split_mode default 'household_rule', assigned uuid default null, cuotas boolean default true,
  closing jsonb default '{"kind":"day_of_month","day":20}', due jsonb default '{"kind":"day_of_month","day":5}',
  first_on date default current_date + 3, off smallint default 0) returns uuid language sql as $$
  select public.save_payment_method(id, name, payer, mode, assigned, cuotas, closing, due, first_on, off)
$$;
create temp table r (k text, id uuid);
grant all on r to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;
update public.household_members set status = 'inactive', split_weight = 0 where id = pg_temp.m('1c');

select tests.as_anon();
select throws_ok($$select pg_temp.guardar()$$, '42501', null, 'anónimo no crea medios');
select tests.as_user(null);
select throws_ok($$select pg_temp.guardar()$$, '28000', null, 'sin sesión tampoco');
select tests.as_user(pg_temp.u('b1'));
select throws_ok($$select pg_temp.guardar()$$, '42501', null, 'ni un miembro común');
select throws_ok($$select public.archive_payment_method(pg_temp.m('da'))$$, '42501', null, 'ni archiva');
select throws_ok($$select public.save_card(null, pg_temp.m('da'), pg_temp.m('1b'), null, null, null)$$, '42501', null, 'ni crea tarjetas');

-- Validaciones
select tests.as_user(pg_temp.u('a1'));
select throws_ok($$select pg_temp.guardar(due => null)$$, '23514', null, 'un cierre sin vencimiento');
select throws_ok($$select pg_temp.guardar(payer => pg_temp.m('1c'))$$, '23514', null, 'un pagador que ya no está');
select throws_ok($$select pg_temp.guardar(payer => pg_temp.m('2f'))$$, 'P0002', null, 'un pagador de otro hogar');
select throws_ok($$select pg_temp.guardar(assigned => pg_temp.m('1b'))$$, '23514', null, 'asignado sin ese modo');
select throws_ok($$select pg_temp.guardar(mode => 'assigned_to_member', assigned => pg_temp.m('1e'))$$, '23514', null, 'el fondo no consume');
select throws_ok($$select pg_temp.guardar(payer => null)$$, '23514', null, 'el efectivo no tiene cierre');
select throws_ok($$select pg_temp.guardar(first_on => null)$$, '22023', null, 'con cierre hace falta la primera fecha');
select throws_ok($$select pg_temp.guardar(off => 9::smallint)$$, '22023', null, 'y un período cercano');
select throws_ok($$select pg_temp.guardar(id => pg_temp.m('ff'))$$, 'P0002', null, 'un medio inexistente');
select throws_ok($$select pg_temp.guardar(name => ' visa ')$$, '23505', null, 'repetir el pedido no lo duplica');
select throws_ok($$select pg_temp.guardar(name => '  ')$$, '23514', null, 'sin nombre');
select is((select count(*) from public.payment_methods), 1::bigint, 'nada quedó a medias');

-- Crear
select lives_ok($$insert into r select 'visa', pg_temp.guardar(name => ' Visa banco ')$$, 'crea la cuenta');
select is((select name || '/' || allows_installments || '/' || (payer_member_id = pg_temp.m('1a')) from public.payment_methods where id = (select id from r where k = 'visa')),
          'Visa banco/true/true', 'quedó guardada');
select is((select cycle_id || '/' || (closes_on - current_date) || '/' || status from public.card_statements where payment_method_id = (select id from r where k = 'visa')),
          pg_temp.m('c0') || '/3/estimated', 'con su primer resumen, en el período del cierre');
select ok((select extract(day from due_on) = 5 and due_on > closes_on from public.card_statements where payment_method_id = (select id from r where k = 'visa')), 'y su vencimiento según la regla');
select lives_ok($$insert into r select 'off', pg_temp.guardar(name => 'Con período siguiente', off => 1::smallint)$$, 'el primero puede caer en el período siguiente');
select is((select cycle_id from public.card_statements where payment_method_id = (select id from r where k = 'off')), pg_temp.m('c1'), 'y cae ahí');
select lives_ok($$insert into r select 'mano', pg_temp.guardar(name => 'A mano', closing => '{"kind":"manual"}', due => '{"kind":"manual"}')$$, 'con fechas a mano');
select is((select due_on - closes_on from public.card_statements where payment_method_id = (select id from r where k = 'mano')), 10, 'el primer vencimiento se estima a 10 días');
select lives_ok($$insert into r select 'deb', pg_temp.guardar(name => 'Débito', closing => null, due => null, first_on => null, off => null)$$, 'sin cierre');
select is((select count(*) from public.card_statements where payment_method_id = (select id from r where k = 'deb')), 0::bigint, 'no tiene resúmenes');
select lives_ok($$insert into r select 'usa', pg_temp.guardar(name => 'Quien la usa', mode => 'assigned_to_member', closing => null, due => null)$$, 'de quien la usa');
select lives_ok($$insert into r select 'fondo', pg_temp.guardar(name => 'Conjunta', payer => pg_temp.m('1e'), closing => null, due => null)$$, 'el fondo puede pagar');

-- Editar. Se agregan dos resúmenes: uno confirmado y uno estimado.
select tests.as_owner();
update public.card_statements set status = 'confirmed' where payment_method_id = (select id from r where k = 'visa');
insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
select pg_temp.m('10'), id, pg_temp.m('c1'), current_date + 33, current_date + 48 from r where k = 'visa';
create temp table confirmed_before as select closes_on, due_on from public.card_statements where payment_method_id = (select id from r where k = 'visa') and status = 'confirmed';
grant select on confirmed_before to authenticated;
select tests.as_user(pg_temp.u('a1'));
select lives_ok($$select pg_temp.guardar(id => (select id from r where k = 'visa'), name => 'Visa propia', closing => '{"kind":"day_of_month","day":12}')$$, 'cambia la regla de cierre');
select results_eq($$select closes_on, due_on from public.card_statements where payment_method_id = (select id from r where k = 'visa') and status = 'confirmed'$$,
                  $$select closes_on, due_on from confirmed_before$$, 'el confirmado no se toca');
select ok((select extract(day from closes_on) = 12 and closes_on - (select closes_on from confirmed_before) >= 15 and cycle_id = pg_temp.m('c1')
             from public.card_statements where payment_method_id = (select id from r where k = 'visa') and status = 'estimated'),
          'el estimado se vuelve a fechar, en su período');
select lives_ok($$select pg_temp.guardar(id => (select id from r where k = 'visa'), name => 'Visa propia', closing => null, due => null)$$, 'deja de tener cierre');
select is((select string_agg(status::text, ',') from public.card_statements where payment_method_id = (select id from r where k = 'visa')), 'confirmed', 'se van los estimados y queda el confirmado');
select lives_ok($$select pg_temp.guardar(id => (select id from r where k = 'visa'), name => 'Visa propia', first_on => null, off => null)$$, 'al volver a tener cierre sigue desde el confirmado');
select lives_ok($$select pg_temp.guardar(id => (select id from r where k = 'deb'), name => 'Débito', first_on => current_date + 5)$$, 'a uno sin resúmenes se le agrega cierre');
select is((select count(*) from public.card_statements where payment_method_id = (select id from r where k = 'deb')), 1::bigint, 'y crea el primero');
select throws_ok($$select pg_temp.guardar(id => (select id from r where k = 'deb'), payer => null)$$, '23514', null, 'no se le puede sacar el pagador');

-- Tarjetas
select throws_ok($$select public.save_card(null, pg_temp.m('ff'), pg_temp.m('1b'), null, null, null)$$, 'P0002', null, 'de un medio inexistente');
select throws_ok($$select public.save_card(null, (select id from r where k = 'visa'), pg_temp.m('2f'), null, null, null)$$, 'P0002', null, 'de alguien de otro hogar');
select throws_ok($$select public.save_card(null, (select id from r where k = 'visa'), pg_temp.m('1c'), null, null, null)$$, '23514', null, 'de alguien que ya no está');
select throws_ok($$select public.save_card(null, (select id from r where k = 'visa'), pg_temp.m('1b'), null, 'household_rule', pg_temp.m('1b'))$$, '23514', null, 'asignada sin ese modo');
select lives_ok($$insert into r select 'card', public.save_card(null, (select id from r where k = 'visa'), pg_temp.m('1b'), ' Adicional ', null, null)$$, 'crea la de Beto');
select lives_ok($$select public.save_card((select id from r where k = 'card'), (select id from r where k = 'visa'), pg_temp.m('1a'), 'Mía', 'ask_always', null)$$, 'y la cambia');
select throws_ok($$select public.save_card((select id from r where k = 'card'), (select id from r where k = 'deb'), pg_temp.m('1a'), 'Mía', null, null)$$, '22023', null, 'pero no de medio');
select throws_ok($$select public.save_card(null, (select id from r where k = 'visa'), pg_temp.m('1a'), 'mía', null, null)$$, '23505', null, 'repetir el pedido no la duplica');
select lives_ok($$insert into r select 'vieja', public.save_card(null, (select id from r where k = 'visa'), pg_temp.m('1a'), 'Vieja', null, null)$$, 'otra con otro nombre, sí');
select tests.as_user(pg_temp.u('b1'));
select throws_ok($$select public.archive_card((select id from r where k = 'vieja'))$$, '42501', null, 'un miembro común no la archiva');
select tests.as_user(pg_temp.u('f1'));
select throws_ok($$select public.archive_card((select id from r where k = 'vieja'))$$, 'P0002', null, 'ni otro hogar');
select tests.as_user(pg_temp.u('a1'));
select lives_ok($$select public.archive_card((select id from r where k = 'vieja'))$$, 'se archiva sola');
select is((select string_agg(label, ',') from public.payment_cards where archived_at is null), 'Mía', 'sin tocar las demás');

-- Archivar
select tests.as_user(pg_temp.u('f1'));
select throws_ok($$select public.archive_payment_method((select id from r where k = 'visa'))$$, 'P0002', null, 'otro hogar no lo archiva');
select tests.as_user(pg_temp.u('a1'));
select lives_ok($$select public.archive_payment_method((select id from r where k = 'visa'))$$, 'lo archiva');
select is((select (archived_at is not null)::text from public.payment_methods where id = (select id from r where k = 'visa'))
       || (select (archived_at is not null)::text from public.payment_cards where id = (select id from r where k = 'card')), 'truetrue', 'con sus tarjetas, sin borrar');
select throws_ok($$select pg_temp.guardar(id => (select id from r where k = 'visa'))$$, '23514', null, 'archivado no se edita');
select throws_ok($$select public.save_card(null, (select id from r where k = 'visa'), pg_temp.m('1b'), null, null, null)$$, '23514', null, 'ni se le agregan tarjetas');

select * from finish();
rollback;
