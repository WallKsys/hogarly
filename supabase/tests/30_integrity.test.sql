begin;
select plan(9);
select tests.seed_home();

select throws_ok($$select tests.run($q$select tests.tx('1a',100,'common','open','{"1a":150,"1b":-50}')$q$)$$, '23514', null, 'un reparto 150/-50 se rechaza');

create function pg_temp.soft() returns void language plpgsql as $$
declare t uuid;
begin
  t := tests.tx('1a', 100, 'common', 'open', '{"1a":50,"1b":50}');
  set constraints all immediate;
  set constraints all deferred;
  alter table public.transaction_shares disable trigger user;
  update public.transaction_shares set amount_minor = 49 where transaction_id = t and member_id = '1a000000-0000-0000-0000-000000000000';
  alter table public.transaction_shares enable trigger user;
  -- El reparto quedó mal a propósito: si el borrado lógico disparara el control, fallaría.
  update public.transactions set deleted_at = now(), deleted_by_member_id = '1a000000-0000-0000-0000-000000000000' where id = t;
  set constraints all immediate;
  raise exception 'deshacer' using errcode = 'ZZ001';
end $$;
select throws_ok('select pg_temp.soft()', 'ZZ001', null, 'el borrado lógico no dispara el control');

select throws_ok($$select tests.run($q$select tests.tx('1a',100,'common','open','{"1a":50,"1b":49}')$q$)$$, '23514', null, 'reparto que no suma se rechaza');
select throws_ok($$select tests.run($q$select tests.tx('1a',100,'common','open','{"1a":50,"1e":50}')$q$)$$, '23514', null, 'el fondo no consume');
select throws_ok($$select tests.run($q$select tests.tx('1a',100,'common','private','{"1a":50,"1b":50}')$q$)$$, '23514', null, 'un gasto común no puede ser privado');
select throws_ok($$select tests.run($q$select tests.tx('1a',100,'common','open','{"1a":100}','c0','1a','cb')$q$)$$, '23503', null, 'categoría de otro hogar se rechaza');
select throws_ok($$select tests.run($q$insert into public.household_members (household_id, display_name) values ('10000000-0000-0000-0000-000000000000', 'Sin nadie')$q$)$$, '23514', null, 'miembro activo sin usuario ni responsable se rechaza');
select throws_ok($$select tests.run($q$insert into public.household_members (household_id, user_id, display_name) values ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'Ana')$q$)$$, '23505', null, 'un hogar por usuario');
select throws_ok($$select tests.run($q$delete from auth.users where email = 'caro@example.test'$q$)$$, '23514', null, 'no se borra un usuario sin desactivar su miembro');

select * from finish();
rollback;
