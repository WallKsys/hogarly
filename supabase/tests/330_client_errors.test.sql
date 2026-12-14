-- El registro de errores de la app: solo lo escribe `api`, con tope por persona y vencimiento.
begin;
select plan(8);
select tests.seed_home();

insert into private.client_errors (user_id, message, stack, screen, app_version, created_at)
values ('00000000-0000-0000-0000-0000000000a1', 'viejo', '', 'raiz', '1', now() - interval '91 days');

select tests.as_api('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$insert into private.client_errors (message, stack, screen, app_version) values ('se rompió', 'en x', 'gasto/[id]', '1.0.0 apk')$$, 'api guarda un error');

select tests.as_owner();
select results_eq($$select user_id::text, message, stack, screen, app_version from private.client_errors$$,
  $$values ('00000000-0000-0000-0000-0000000000a1', 'se rompió', 'en x', 'gasto/[id]', '1.0.0 apk')$$,
  'queda a nombre de quien llama, y lo de más de 90 días se borra');

select tests.as_api('00000000-0000-0000-0000-0000000000a1');
do $$ begin for n in 1..25 loop
  insert into private.client_errors (message, stack, screen, app_version) values ('otro ' || n, '', 'raiz', '1');
end loop; end $$;
select tests.as_owner();
select is((select count(*) from private.client_errors), 20::bigint, 'hasta 20 por persona y por día');

select tests.as_api('00000000-0000-0000-0000-0000000000b1');
insert into private.client_errors (message, stack, screen, app_version) values ('de Beto', '', 'raiz', '1');
select tests.as_owner();
select is((select count(*) from private.client_errors), 21::bigint, 'el tope de una persona no calla a otra');

select tests.as_api(null);
insert into private.client_errors (message, stack, screen, app_version) values ('de nadie', '', 'raiz', '1');
select tests.as_owner();
select is((select count(*) from private.client_errors), 21::bigint, 'sin identidad no guarda nada');

select tests.as_api('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$insert into private.client_errors (user_id, message, stack, screen, app_version) values ('00000000-0000-0000-0000-0000000000b1', 'x', '', 'raiz', '1')$$,
  '42501', null, 'ni api puede escribir a nombre de otro');

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$insert into private.client_errors (message, stack, screen, app_version) values ('x', '', 'raiz', '1')$$, '42501', null, 'la app no escribe: pasa por api');
select throws_ok($$select * from private.client_errors$$, '42501', null, 'ni lee la tabla');

select * from finish();
rollback;
