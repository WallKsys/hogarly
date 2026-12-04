begin;
select plan(7);
select tests.seed_home();

select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$insert into public.purchases (id, household_id, payment_method_id, purchased_on, created_by_member_id) values (gen_random_uuid(), '10000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000', current_date, '1a000000-0000-0000-0000-000000000000')$$, '42501', null, 'nadie inserta gastos directo ni se hace pasar por otro');
select throws_ok($$update public.household_members set role = 'admin'$$, '42501', null, 'nadie se hace administrador');
select throws_ok($$insert into public.categories (household_id, name) values ('10000000-0000-0000-0000-000000000000', 'x')$$, '42501', null, 'un miembro común no crea categorías');
select throws_ok($$select * from private.notification_outbox$$, '42501', null, 'la cola de avisos no es accesible');
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$insert into public.categories (household_id, name) values ('10000000-0000-0000-0000-000000000000', 'Casa')$$, '42501', null, 'ni la administradora crea categorías directo: pasa por api');
select tests.as_user(null);
select is((select count(*) from public.households) + (select count(*) from public.transactions), 0::bigint, 'sin usuario no se ve nada');
select tests.as_anon();
select throws_ok($$select * from public.households$$, '42501', null, 'anónimo: rechazado');

select * from finish();
rollback;
