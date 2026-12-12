-- Lo que la base deja hacer con los pagos: api escribe solo en su hogar y sin borrar; sin fechas futuras; la versión
-- sube sola; y quién ve cada pago.
begin;
select plan(12);
select tests.seed_home();

select tests.as_api('00000000-0000-0000-0000-0000000000b1');
select lives_ok($$insert into public.settlement_payments (id, household_id, from_member_id, to_member_id, amount_minor, paid_on, created_by_member_id)
  values ('9a000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000000', '1b000000-0000-0000-0000-000000000000',
          '1a000000-0000-0000-0000-000000000000', 1000, current_date - 1, '1b000000-0000-0000-0000-000000000000')$$,
  'api registra un pago de su hogar');
select throws_ok($$insert into public.settlement_payments (household_id, from_member_id, to_member_id, amount_minor, paid_on, created_by_member_id)
  values ('10000000-0000-0000-0000-000000000000', '1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000', 1000,
          current_date + 2, '1b000000-0000-0000-0000-000000000000')$$,
  '23514', null, 'sin fecha futura');
select throws_ok($$insert into public.settlement_payments (household_id, from_member_id, to_member_id, amount_minor, paid_on, created_by_member_id)
  values ('20000000-0000-0000-0000-000000000000', '2f000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000', 1000,
          current_date - 1, '1b000000-0000-0000-0000-000000000000')$$,
  '42501', null, 'no escribe en otro hogar');
select throws_ok($$update public.settlement_payments set status = 'rejected', resolved_by_member_id = '1a000000-0000-0000-0000-000000000000', resolved_at = now()
  where id = '9a000000-0000-0000-0000-000000000001'$$, '23514', null, 'rechazar sin nota no se puede');
update public.settlement_payments set status = 'rejected', rejection_note = 'No llegó', resolved_by_member_id = '1a000000-0000-0000-0000-000000000000', resolved_at = now()
 where id = '9a000000-0000-0000-0000-000000000001';
select is((select version from public.settlement_payments where id = '9a000000-0000-0000-0000-000000000001'), 2, 'la versión sube al cambiar');
select throws_ok($$delete from public.settlement_payments$$, '42501', null, 'api no borra pagos');

select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$update public.settlement_payments set amount_minor = 1$$, '42501', null, 'la app no escribe pagos');

-- Visibilidad en un hogar cerrado (Beto es privado): Caro no ve lo de Beto con Ana.
select tests.as_owner();
insert into public.settlement_payments (id, household_id, from_member_id, to_member_id, amount_minor, paid_on, created_by_member_id) values
  ('9a000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000',
   '1e000000-0000-0000-0000-000000000000', 500, current_date - 1, '1a000000-0000-0000-0000-000000000000'),
  ('9a000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000000', '1e000000-0000-0000-0000-000000000000',
   '1a000000-0000-0000-0000-000000000000', 700, current_date - 1, '1a000000-0000-0000-0000-000000000000');
select tests.as_user('00000000-0000-0000-0000-0000000000c1');
select is((select count(*) from public.settlement_payments where id = '9a000000-0000-0000-0000-000000000001'), 0::bigint, 'un tercero no ve un pago ajeno');
select is((select count(*) from public.settlement_payments where id = '9a000000-0000-0000-0000-000000000002'), 1::bigint,
  'pero sí el que solo puede confirmar un tercero: Ana le paga al fondo que tiene a cargo');
select is((select count(*) from public.settlement_payments where id = '9a000000-0000-0000-0000-000000000003'), 0::bigint,
  'no el que le hace el fondo a Ana: ese lo confirma ella');
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select is((select count(*) from public.settlement_payments), 2::bigint, 'Beto ve el suyo y el que puede confirmar');
select tests.as_user('00000000-0000-0000-0000-0000000000f1');
select is((select count(*) from public.settlement_payments), 0::bigint, 'otro hogar no ve nada');

select * from finish();
rollback;
