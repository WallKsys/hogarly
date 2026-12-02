begin;
select plan(8);
select tests.seed_home();
select tests.tx('1a', 500, 'personal', 'open', '{"1a":500}');

select tests.as_anon();
select throws_ok($$select public.set_my_profile('X', 'open', true)$$, '42501', null, 'anónimo no cambia perfiles');
select tests.as_user(null);
select throws_ok($$select public.set_my_profile('X', 'open', true)$$, '28000', null, 'sin sesión no se cambia');
select tests.as_user('00000000-0000-0000-0000-0000000000ff');
select throws_ok($$select public.set_my_profile('X', 'open', true)$$, '28000', null, 'sin hogar tampoco');

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.set_my_profile('   ', 'open', true)$$, '23514', null, 'el nombre vacío se rechaza');
select lives_ok($$select public.set_my_profile('  Anita ', 'private', false)$$, 'Ana cambia su perfil');
select is((select display_name || '/' || visibility || '/' || notifications_enabled from public.household_members
            where id = '1a000000-0000-0000-0000-000000000000'), 'Anita/private/false', 'quedó guardado, sin espacios de más');
select is((select string_agg(display_name || visibility, ',' order by display_name) from public.household_members
            where id <> '1a000000-0000-0000-0000-000000000000'), 'Abuelaopen,Betoprivate,Caroopen,Fondoopen', 'nadie más cambió');
select is((select visibility::text from public.transactions where amount_minor = 500), 'open', 'pasar a privado no toca gastos ya guardados');

select * from finish();
rollback;
