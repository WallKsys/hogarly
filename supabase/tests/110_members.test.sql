begin;
select plan(55);
select tests.seed_home();
-- Atajos: Z completa los prefijos 1a, 1b, …
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
create function pg_temp.w(variadic p text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('member_id', pg_temp.m(split_part(x, ':', 1)), 'weight', split_part(x, ':', 2)::numeric)) from unnest(p) x
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Permisos
select tests.as_anon();
select throws_ok($$select public.add_unconnected_member('Nene', pg_temp.m('1a'))$$, '42501', null, 'anónimo no agrega');
select throws_ok($$select public.deactivate_member(pg_temp.m('1b'), pg_temp.m('1a'), true)$$, '42501', null, 'anónimo no desactiva');
select tests.as_user(null);
select throws_ok($$select public.enable_fund('Pozo', pg_temp.m('1a'))$$, '28000', null, 'sin sesión no se crea el fondo');
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.add_unconnected_member('Nene', pg_temp.m('1b'))$$, '42501', null, 'un miembro común no agrega');
select throws_ok($$select public.update_member(pg_temp.m('1c'), 'X', 'admin', null)$$, '42501', null, 'ni cambia roles');
select throws_ok($$select public.set_household_split('equal', '[]')$$, '42501', null, 'ni el reparto');
select throws_ok($$select public.enable_fund('Pozo', pg_temp.m('1a'))$$, '42501', null, 'ni crea el fondo');
select throws_ok($$select public.deactivate_member(pg_temp.m('1c'), pg_temp.m('1a'), true)$$, '42501', null, 'ni saca a otro');

-- Agregar
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select tests.run($q$select public.add_unconnected_member(' Nene ', pg_temp.m('1b'))$q$)$$, 'agrega a Nene a cargo de Beto');
select is((select display_name || '/' || split_weight || '/' || guardian_member_id from public.household_members where display_name = 'Nene'),
          'Nene/1.00/' || pg_temp.m('1b'), 'en partes iguales participa');
select throws_ok($$select public.add_unconnected_member('nene', pg_temp.m('1a'))$$, '23505', null, 'repetir el pedido no lo duplica');
select throws_ok($$select public.add_unconnected_member('X', pg_temp.m('1d'))$$, '23514', null, 'el responsable tiene que ser registrado');
select throws_ok($$select public.add_unconnected_member('X', pg_temp.m('1e'))$$, '23514', null, 'el fondo no es responsable');
select throws_ok($$select public.add_unconnected_member('X', pg_temp.m('2f'))$$, 'P0002', null, 'un responsable de otro hogar no existe');
select throws_ok($$select public.add_unconnected_member('X', null)$$, 'P0002', null, 'hace falta un responsable');
select throws_ok($$select public.add_unconnected_member('  ', pg_temp.m('1a'))$$, '23514', null, 'hace falta un nombre');

-- Editar y roles
select lives_ok($$select public.update_member(pg_temp.m('1d'), 'Abu', 'member', pg_temp.m('1c'))$$, 'cambia nombre y responsable de Abuela');
select is((select display_name || guardian_member_id from public.household_members where id = pg_temp.m('1d')), 'Abu' || pg_temp.m('1c'), 'quedó');
select throws_ok($$select public.update_member(pg_temp.m('1d'), 'Abu', 'admin', pg_temp.m('1c'))$$, '23514', null, 'sin usuario no es administradora');
select throws_ok($$select public.update_member(pg_temp.m('1d'), 'Abu', 'member', null)$$, 'P0002', null, 'ni queda sin responsable');
select throws_ok($$select public.update_member(pg_temp.m('1b'), 'Beto', 'member', pg_temp.m('1a'))$$, '23514', null, 'un registrado no tiene responsable');
select throws_ok($$select public.update_member(pg_temp.m('2f'), 'Zoe', 'member', null)$$, 'P0002', null, 'un miembro de otro hogar no existe');
select throws_ok($$select public.update_member(pg_temp.m('1a'), 'Ana', 'member', null)$$, '23514', null, 'no se quita el rol a la última administradora');
select throws_ok($$select public.deactivate_member(pg_temp.m('1a'), pg_temp.m('1b'), true)$$, '23514', null, 'ni se la desactiva');
select lives_ok($$select public.update_member(pg_temp.m('1b'), 'Beto', 'admin', null)$$, 'Beto pasa a administrador');
select lives_ok($$select public.update_member(pg_temp.m('1a'), 'Ana', 'member', null)$$, 'con dos, Ana puede dejar el rol');
select throws_ok($$select public.update_member(pg_temp.m('1b'), 'Beto', 'member', null)$$, '42501', null, 'y ya no puede quitárselo a Beto');
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.update_member(pg_temp.m('1b'), 'Beto', 'member', null)$$, '23514', null, 'Beto es el último: no puede dejarlo');
select lives_ok($$select public.update_member(pg_temp.m('1a'), 'Ana', 'admin', null)$$, 'Ana vuelve a ser administradora');
select lives_ok($$select public.update_member(pg_temp.m('1b'), 'Beto', 'member', null)$$, 'y Beto deja de serlo');

-- Reparto. Activos: Ana, Beto, Caro, Abu y Nene. Nene tiene id propio: se lo desactiva antes.
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select tests.run($q$select public.deactivate_member((select id from public.household_members where display_name = 'Nene'), pg_temp.m('1a'), false)$q$)$$, 'desactiva a Nene');
select throws_ok($$select tests.run($q$select public.set_household_split('percentage', pg_temp.w('1a:70', '1b:20', '1c:0', '1d:0'))$q$)$$, '23514', null, '70/20 se rechaza');
select throws_ok($$select public.set_household_split('percentage', pg_temp.w('1a:70', '1b:30'))$$, '22023', null, 'faltan miembros activos');
select throws_ok($$select public.set_household_split('percentage', pg_temp.w('1a:70', '1a:30', '1b:0', '1c:0'))$$, '22023', null, 'un miembro repetido');
select throws_ok($$select public.set_household_split('percentage', pg_temp.w('1a:70', '1b:30', '1c:0', '1d:0', '1e:0'))$$, '22023', null, 'el fondo no tiene parte');
select throws_ok($$select public.set_household_split('percentage', pg_temp.w('1a:70', '1b:30', '1c:0', '2f:0'))$$, 'P0002', null, 'un miembro ajeno no existe');
select throws_ok($$select public.set_household_split('percentage', '{}')$$, '22023', null, 'tiene que ser una lista');
select lives_ok($$select tests.run($q$select public.set_household_split('percentage', pg_temp.w('1a:70', '1b:30', '1c:0', '1d:0'))$q$)$$, '70/30 pasa');
select is((select split_basis::text from public.households) || (select string_agg(split_weight::text, ',' order by id) from public.household_members where status = 'active' and kind = 'person'),
          'percentage70.00,30.00,0.00,0.00', 'quedó guardado');
select lives_ok($$select tests.run($q$select public.add_unconnected_member('Bebe', pg_temp.m('1a'))$q$)$$, 'se suma Bebe con porcentajes');
select is((select split_weight from public.household_members where display_name = 'Bebe'), 0.00::numeric, 'entra con 0');

-- Salida. Beto tiene 30 %, un medio propio y una tarjeta en el medio de Ana; Abu está a cargo de Caro.
select tests.as_owner();
insert into public.payment_methods (id, household_id, name, payer_member_id, default_split_mode, assigned_member_id) values
  (pg_temp.m('d1'), pg_temp.m('10'), 'Banco de Ana', pg_temp.m('1a'), 'household_rule', null),
  (pg_temp.m('d2'), pg_temp.m('10'), 'Banco de Beto', pg_temp.m('1b'), 'household_rule', null),
  (pg_temp.m('d3'), pg_temp.m('10'), 'De Beto, paga Ana', pg_temp.m('1a'), 'assigned_to_member', pg_temp.m('1b'));
insert into public.payment_cards (id, household_id, payment_method_id, holder_member_id) values
  (pg_temp.m('e1'), pg_temp.m('10'), pg_temp.m('d1'), pg_temp.m('1b')),
  (pg_temp.m('e2'), pg_temp.m('10'), pg_temp.m('d2'), pg_temp.m('1c')),
  (pg_temp.m('e3'), pg_temp.m('10'), pg_temp.m('d1'), pg_temp.m('1a'));
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.deactivate_member(pg_temp.m('1c'), pg_temp.m('1a'), true)$$, '23514', null, 'Caro tiene a alguien a cargo');
select throws_ok($$select public.deactivate_member(pg_temp.m('1b'), pg_temp.m('1a'), true)$$, '23514', null, 'Beto tiene parte en el reparto');
select lives_ok($$select tests.run($q$select public.set_household_split('percentage', pg_temp.w('1a:100', '1b:0', '1c:0', '1d:0') ||
  jsonb_build_array(jsonb_build_object('member_id', (select id from public.household_members where display_name = 'Bebe'), 'weight', 0)))$q$)$$, 'se reasigna su parte');
select throws_ok($$select public.deactivate_member(pg_temp.m('1b'), pg_temp.m('1a'), false)$$, '23514', null, 'sin confirmar el archivo no sale');
select throws_ok($$select public.deactivate_member(pg_temp.m('1b'), pg_temp.m('1c'), true)$$, '23514', null, 'de sus pagos responde un administrador');
select throws_ok($$select public.deactivate_member(pg_temp.m('1b'), pg_temp.m('2f'), true)$$, 'P0002', null, 'de este hogar');
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select lives_ok($$select tests.run($q$select public.deactivate_member(pg_temp.m('1b'), pg_temp.m('1a'), true)$q$)$$, 'Beto sale por su cuenta');
select is((select count(*) from public.households), 0::bigint, 'y pierde el acceso en el momento');
select tests.as_owner();
select is((select string_agg(left(id::text, 2), ',' order by id) from public.payment_methods where archived_at is not null and household_id = pg_temp.m('10'))
       || '/' || (select string_agg(left(id::text, 2), ',' order by id) from public.payment_cards where archived_at is not null),
          'd2/e1,e2', 'se archivan su medio, las tarjetas de ese medio y las suyas; nada más');
select is((select default_split_mode::text || coalesce(assigned_member_id::text, '-') from public.payment_methods where id = pg_temp.m('d3')),
          'ask_always-', 'un medio de otro que era "de Beto" pasa a preguntar');
select is((select guardian_member_id::text || role || (left_at is not null) from public.household_members where id = pg_temp.m('1b')),
          pg_temp.m('1a')::text || 'member' || 'true', 'Ana responde por sus pagos');

-- Fondo
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.enable_fund('Pozo', pg_temp.m('1a'))$$, '23505', null, 'ya hay un fondo activo');
select lives_ok($$select tests.run($q$select public.deactivate_member(pg_temp.m('1e'), pg_temp.m('1a'), false); select public.enable_fund('Pozo', pg_temp.m('1c'))$q$)$$, 'se apaga y se vuelve a prender');
select is((select count(*) || max(display_name) || max(split_weight) || max(status::text) || max(guardian_member_id::text) from public.household_members where kind = 'fund'),
          '1Pozo0.00active' || pg_temp.m('1c'), 'es el mismo, sin parte, a cargo de Caro');

select * from finish();
rollback;
