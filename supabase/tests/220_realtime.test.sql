-- Realtime solo avisa qué tabla cambió, en el canal privado del hogar; la fila no viaja.
begin;
select plan(10);
select tests.seed_home();
delete from realtime.messages;

update public.household_members set display_name = 'Anita' where id = '1a000000-0000-0000-0000-000000000000';
select is((select count(*) from realtime.messages), 1::bigint, 'un cambio deja un mensaje');
select is((select topic || '/' || event || '/' || private::text from realtime.messages), 'hogar:10000000-0000-0000-0000-000000000000/changed/true',
  'en el tópico del hogar, con el evento changed y privado');
select is((select payload - 'id' from realtime.messages), '{"table":"household_members"}'::jsonb,
  'el payload trae solo la tabla (el id es el del mensaje que agrega Realtime), ninguna columna de la fila');

-- El hogar mismo se identifica por su id.
update public.households set name = 'Casa nueva' where id = '10000000-0000-0000-0000-000000000000';
select is((select count(*) from realtime.messages where topic = 'hogar:10000000-0000-0000-0000-000000000000' and payload->>'table' = 'households'), 1::bigint,
  'un cambio en households avisa al hogar por su id');

-- Lo de otro hogar va a su propio tópico.
update public.household_members set display_name = 'Zoe 2' where id = '2f000000-0000-0000-0000-000000000000';
select is((select count(*) from realtime.messages where topic = 'hogar:20000000-0000-0000-0000-000000000000'), 1::bigint, 'el otro hogar tiene su tópico');

-- Realtime informa el tópico al que se suscribió cada conexión, y la política decide si puede escucharlo.
select set_config('realtime.topic', 'hogar:10000000-0000-0000-0000-000000000000', true);
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select count(*) from realtime.messages where topic = 'hogar:10000000-0000-0000-0000-000000000000'), 2::bigint, 'un miembro activo lee los mensajes de su tópico');
select tests.as_owner();
select set_config('realtime.topic', 'hogar:20000000-0000-0000-0000-000000000000', true);
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select count(*) from realtime.messages), 0::bigint, 'pero no puede escuchar el tópico de otro hogar');
select tests.as_owner();
select set_config('realtime.topic', 'hogar:10000000-0000-0000-0000-000000000000', true);
select tests.as_user('00000000-0000-0000-0000-0000000000f1');
select is((select count(*) from realtime.messages), 0::bigint, 'una persona de otro hogar no escucha este');
select tests.as_anon();
select is((select count(*) from realtime.messages), 0::bigint, 'anon no escucha ninguno');

-- Los gastos también avisan, sin datos de la fila.
select tests.as_owner();
delete from realtime.messages;
select tests.tx('1a', 1000, 'common', 'open', '{"1a":500,"1c":500}');
select set_eq($$select distinct payload->>'table' from realtime.messages$$, array['purchases', 'transactions', 'transaction_shares'],
  'una compra avisa por sus tres tablas');

select * from finish();
rollback;
