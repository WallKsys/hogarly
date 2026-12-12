-- balance_breakdown y household_transfers: mismas reglas que my_balances, y sin mostrar de más.
begin;
select plan(25);
select tests.seed_home();
select tests.seed_balances();
-- Conceptos para ver qué se muestra y a quién.
update public.transactions set concept = 'Regalo' where amount_minor = 15000000;
update public.transactions set concept = 'Aporte' where amount_minor = 3000000;

-- Beto con Ana: 55.000.000, con el pago pendiente sin descontar.
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select is((select sum(amount_minor)::bigint from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where status = 'counted'),
  55000000::bigint, 'los renglones contados de Beto con Ana suman 55.000.000');
select is((select sum(amount_minor)::bigint from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where status = 'counted'),
  (select owed_minor from public.my_balances() where other_member_id = '1a000000-0000-0000-0000-000000000000'), 'y es lo mismo que my_balances');
select is((select count(*) from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where status = 'pending'),
  1::bigint, 'el pago sin confirmar aparece como pendiente');
select is((select amount_minor from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where status = 'pending'),
  -50000000::bigint, 'con signo negativo: Beto pagó');
select is((select count(*) from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where amount_minor = 4950000),
  0::bigint, 'la compra de un período que no empezó no aparece');
select is((select concept from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where amount_minor = 15000000),
  'Regalo', 'Beto ve el concepto de un gasto que lo involucra');
select is((select concept from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where amount_minor = 46000000),
  'Comida', 'un gasto visible sin concepto se nombra por su categoría');

-- Confirmado el pago, descuenta.
select tests.as_owner();
select tests.confirm_payments();
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select is((select sum(amount_minor)::bigint from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where status = 'counted'),
  5000000::bigint, 'confirmado el pago quedan 5.000.000');
select is((select count(*) from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where status = 'pending'),
  0::bigint, 'ya no hay pendientes');

-- Un reintegro de 20.000.000 baja 10.000.000 la parte de Beto.
select tests.as_owner();
select tests.tx('1a', -2000000, 'common', 'open', '{"1a":-1000000,"1b":-1000000}');
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select is((select amount_minor from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where kind = 'refund'),
  -1000000::bigint, 'el reintegro es un renglón con su signo');
select is((select sum(amount_minor)::bigint from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where status = 'counted'),
  (select owed_minor from public.my_balances() where other_member_id = '1a000000-0000-0000-0000-000000000000'), 'con reintegro sigue igual a my_balances');

-- Un gasto borrado no cuenta.
select tests.as_owner();
update public.transactions set deleted_at = now(), deleted_by_member_id = '1a000000-0000-0000-0000-000000000000' where amount_minor = 4000000;
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select is((select coalesce(sum(amount_minor), 0)::bigint from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where status = 'counted'),
  0::bigint, 'borrado el de 4.000.000, el saldo queda en cero');

-- Ana ve lo suyo, lo del fondo a su cargo y el privado que pagó.
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select concept from public.balance_breakdown('1a000000-0000-0000-0000-000000000000', '1b000000-0000-0000-0000-000000000000') where amount_minor = -15000000),
  'Regalo', 'Ana ve el concepto del privado que pagó');
select is((select amount_minor from public.balance_breakdown('1e000000-0000-0000-0000-000000000000', '1c000000-0000-0000-0000-000000000000')),
  -3000000::bigint, 'el fondo a su cargo es acreedor de Caro');
select is((select concept from public.balance_breakdown('1e000000-0000-0000-0000-000000000000', '1c000000-0000-0000-0000-000000000000')),
  'Aporte', 'y Ana ve su concepto');
select throws_ok($$select * from public.balance_breakdown('1a000000-0000-0000-0000-000000000000', '2f000000-0000-0000-0000-000000000000')$$,
  '42501', null, 'no se pide el saldo con alguien de otro hogar');

-- Caro no ve lo de otros ni puede pedir su saldo.
select tests.as_user('00000000-0000-0000-0000-0000000000c1');
select is((select count(*) from public.balance_breakdown('1c000000-0000-0000-0000-000000000000', '1b000000-0000-0000-0000-000000000000')),
  0::bigint, 'Caro no tiene nada con Beto: no ve los privados entre Ana y Beto');
select throws_ok($$select * from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000')$$,
  '42501', null, 'Caro no puede pedir el saldo de Beto');
select tests.as_user(gen_random_uuid());
select throws_ok($$select * from public.balance_breakdown('1a000000-0000-0000-0000-000000000000', '1b000000-0000-0000-0000-000000000000')$$,
  '42501', null, 'sin hogar no hay saldos');

-- Un ex miembro a cargo de Ana: ve los montos, no el concepto de lo que no puede ver.
select tests.as_owner();
update public.household_members set status = 'inactive', left_at = now(), guardian_member_id = '1a000000-0000-0000-0000-000000000000'
 where id = '1b000000-0000-0000-0000-000000000000';
select tests.tx('1c', 1000, 'personal', 'private', '{"1b":1000}', creator => '1c');
update public.transactions set concept = 'Secreto' where amount_minor = 1000;
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select amount_minor from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1c000000-0000-0000-0000-000000000000')),
  1000::bigint, 'la responsable ve el monto de lo que debe su ex miembro');
select is((select concept from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1c000000-0000-0000-0000-000000000000')),
  null, 'pero no el concepto del privado');
select is((select purchase_id from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1c000000-0000-0000-0000-000000000000')),
  null, 'ni el gasto al que pertenece');

-- household_transfers: cerrado mientras haya privados.
select is((select count(*) from public.household_transfers()), 0::bigint, 'con gastos privados guardados no hay deudas del hogar');

-- Se abre el hogar: sin privados guardados.
select tests.as_owner();
delete from public.transaction_shares where transaction_id in (select id from public.transactions where visibility = 'private');
delete from public.transactions where visibility = 'private';
select tests.as_user('00000000-0000-0000-0000-0000000000c1');
select set_eq($$select debtor_id, creditor_id, owed_minor from public.household_transfers()$$,
  $$values ('1a000000-0000-0000-0000-000000000000'::uuid, '1b000000-0000-0000-0000-000000000000'::uuid, 15000000::bigint),
           ('1c000000-0000-0000-0000-000000000000'::uuid, '1e000000-0000-0000-0000-000000000000'::uuid, 3000000::bigint)$$,
  'abierto, una fila por par: Ana le debe 15.000.000 a Beto y Caro 3.000.000 al fondo');
select tests.as_user(gen_random_uuid());
select is((select count(*) from public.household_transfers()), 0::bigint, 'sin hogar, nada');

select * from finish();
rollback;
