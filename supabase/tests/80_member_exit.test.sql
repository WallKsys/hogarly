begin;
select plan(6);
select tests.seed_home();
select tests.seed_balances();
select tests.confirm_payments();
select tests.tx('1a', -2000000, 'common', 'open', '{"1a":-1000000,"1b":-1000000}');

update public.household_members
   set status = 'inactive', left_at = now(), guardian_member_id = '1a000000-0000-0000-0000-000000000000'
 where id = '1b000000-0000-0000-0000-000000000000';
select tests.tx('1b', 700, 'personal', 'private', '{"1b":700}', creator => '1b');

select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select is((select count(*) from public.transactions), 0::bigint, 'quien sale pierde el acceso en el momento');
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select count(*) from public.transactions where amount_minor = 700), 0::bigint, 'la responsable no ve los privados del ex miembro');
select is((select owed_minor from public.my_balances('1b000000-0000-0000-0000-000000000000')), 4000000::bigint, 'pero sí su saldo, para confirmar pagos');
select tests.as_owner();
update public.household_members set user_id = null, display_name = 'Ex miembro' where id = '1b000000-0000-0000-0000-000000000000';
select lives_ok($$select tests.run($q$delete from auth.users where email = 'beto@example.test'$q$)$$, 'ya desactivado, su cuenta se puede borrar');
select lives_ok($$select tests.run($q$delete from public.households where id = '10000000-0000-0000-0000-000000000000'$q$)$$, 'un hogar se borra completo');
select is((select count(*) from public.transactions where household_id = '10000000-0000-0000-0000-000000000000')
        + (select count(*) from public.transaction_shares where household_id = '10000000-0000-0000-0000-000000000000')
        + (select count(*) from public.settlement_payments where household_id = '10000000-0000-0000-0000-000000000000')
        + (select count(*) from public.household_members where household_id = '10000000-0000-0000-0000-000000000000'), 0::bigint, 'no quedan restos');

select * from finish();
rollback;
