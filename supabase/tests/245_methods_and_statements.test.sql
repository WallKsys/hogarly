-- Medios, tarjetas y resúmenes son de `api`: la base sube las versiones (ediciones a la vez), no
-- deja escribirlas y cuida el límite del hogar. Quién puede con cada medio lo decide la operación.
begin;
select plan(16);
select tests.seed_home();
insert into public.payment_cards (id, household_id, payment_method_id, holder_member_id, label)
values ('e1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000',
        '1b000000-0000-0000-0000-000000000000', 'Adicional');
insert into public.payment_methods (id, household_id, name, payer_member_id) values
  ('db000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', 'Ajeno', '2f000000-0000-0000-0000-000000000000');
insert into public.card_statements (id, household_id, payment_method_id, cycle_id, closes_on, due_on)
values ('5a000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000',
        'c0000000-0000-0000-0000-000000000000', current_date + 3, current_date + 13);

select tests.as_api('00000000-0000-0000-0000-0000000000a1');
-- Versiones
update public.payment_methods set name = 'Visa', allows_installments = false where name = 'Visa';
select is((select version from public.payment_methods where name = 'Visa'), 1, 'guardar sin cambios no sube la versión del medio');
update public.payment_methods set name = 'Visa Oro' where name = 'Visa';
select is((select version from public.payment_methods where name = 'Visa Oro'), 2, 'cambiar el nombre, sí');
update public.payment_methods set archived_at = now() where name = 'Visa Oro';
select is((select version from public.payment_methods where name = 'Visa Oro'), 3, 'y archivarlo');
update public.payment_cards set label = 'Extra' where label = 'Adicional';
select is((select version from public.payment_cards where label = 'Extra'), 2, 'la tarjeta tiene la suya');
update public.card_statements set status = 'confirmed';
update public.card_statements set closes_on = closes_on - 1;
select is((select version from public.card_statements), 3, 'y cada resumen la suya: confirmarlo y corregirlo la suben');
select throws_ok($$update public.payment_methods set version = 9 where name = 'Visa Oro'$$, '42501', null, 'la versión la escribe solo la base');
select throws_ok($$update public.card_statements set version = 9$$, '42501', null, 'tampoco la de un resumen');

-- Límite del hogar
select is((select count(*) from public.payment_methods where name = 'Ajeno'), 0::bigint, 'no ve medios de otro hogar');
select throws_ok($$insert into public.payment_cards (household_id, payment_method_id, holder_member_id)
  values ('20000000-0000-0000-0000-000000000000', 'db000000-0000-0000-0000-000000000000', '2f000000-0000-0000-0000-000000000000')$$,
  '42501', null, 'ni agrega tarjetas en otro hogar');
select throws_ok($$insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
  values ('20000000-0000-0000-0000-000000000000', 'db000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000000',
          current_date, current_date + 9)$$, '42501', null, 'ni resúmenes');
select tests.as_api('00000000-0000-0000-0000-0000000000f1');
delete from public.card_statements where id = '5a000000-0000-0000-0000-000000000000';
select tests.as_owner();
select is((select count(*) from public.card_statements where id = '5a000000-0000-0000-0000-000000000000'), 1::bigint, 'ni borra los de otro hogar');

-- Un resumen con consumos no se borra, aunque quien llama no vea el consumo.
select ok(not private.statement_has_transactions('5a000000-0000-0000-0000-000000000000'), 'sin consumos');
-- Con un consumo, sí; también si es privado y quien llama no lo ve.
select tests.seed_balances();
update public.transactions set statement_id = '5a000000-0000-0000-0000-000000000000' where visibility = 'private';
select ok(private.statement_has_transactions('5a000000-0000-0000-0000-000000000000'), 'con consumos');
select tests.as_api('00000000-0000-0000-0000-0000000000c1');
select ok(private.statement_has_transactions('5a000000-0000-0000-0000-000000000000')
      and not exists (select 1 from public.transactions where visibility = 'private'),
  'aunque quien llama no vea ninguno (son privados de otro)');
select tests.as_owner();
select ok(has_function_privilege('hogarly_api', 'private.statement_has_transactions(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'private.statement_has_transactions(uuid)', 'execute'),
  'lo pregunta solo la función');

-- La app ya no escribe directo.
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$update public.payment_methods set name = 'Mío'$$, '42501', null, 'la app no cambia medios sin pasar por api');

select * from finish();
rollback;
