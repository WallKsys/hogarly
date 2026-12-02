begin;
select plan(10);

insert into public.households (id, name, currency_code, currency_exponent, time_zone, period_rule) values
  ('40000000-0000-0000-0000-000000000000', 'Jueves', 'ARS', 2, 'UTC', '{"kind":"week_of_month","week":"1","weekday":4}'),
  ('50000000-0000-0000-0000-000000000000', 'Dia31', 'ARS', 2, 'UTC', '{"kind":"day_of_month","day":31}'),
  ('60000000-0000-0000-0000-000000000000', 'Cambia', 'ARS', 2, 'UTC', '{"kind":"day_of_month","day":25}');

-- La función escribe: se llama en su propia instrucción, nunca dentro de un where.
create function pg_temp.cuotas(hh uuid, d date, n int)
returns table (k int, id uuid, seq int, a date, b date) language plpgsql as $$
declare
  first_seq int;
  cid uuid;
begin
  cid := private.ensure_cycle_for_date(hh, d);
  select c.seq into first_seq from public.billing_cycles c where c.id = cid;
  for i in 0 .. n - 1 loop
    cid := private.ensure_cycle_for_seq(hh, first_seq + i);
    return query select i + 1, c.id, c.seq, c.starts_on, c.ends_on from public.billing_cycles c where c.id = cid;
  end loop;
end $$;
create function pg_temp.gaps(hh uuid) returns bigint language sql as $$
  select count(*) from (select starts_on, lag(ends_on) over (order by seq) p
                          from public.billing_cycles where household_id = hh) x
   where p is not null and starts_on <> p + 1
$$;

create temp table r18 as select * from pg_temp.cuotas('40000000-0000-0000-0000-000000000000', '2027-01-06', 18);
select is((select count(distinct id) from r18), 18::bigint, '18 cuotas crean 18 períodos distintos');
select is((select a from r18 where k = 2), '2027-01-07'::date, 'la cuota 2 no saltea el período del 7 ene');
select is(pg_temp.gaps('40000000-0000-0000-0000-000000000000'), 0::bigint, 'sin huecos ni superposición (inicio móvil)');
select ok(not exists (select 1 from r18 where a <> private.resolve_date_rule('{"kind":"week_of_month","week":"1","weekday":4}', a)), 'cada período empieza el día de la regla');
select is((select count(*) from pg_temp.cuotas('40000000-0000-0000-0000-000000000000', '2027-01-06', 18) c join r18 using (id)), 18::bigint, 'repetir no crea otros');

do $$ begin perform private.ensure_cycle_for_date('40000000-0000-0000-0000-000000000000', '2025-03-15'); end $$;
select ok(pg_temp.gaps('40000000-0000-0000-0000-000000000000') = 0
      and exists (select 1 from public.billing_cycles where household_id = '40000000-0000-0000-0000-000000000000'
                     and seq < 0 and '2025-03-15' between starts_on and ends_on), 'un gasto viejo crea períodos hacia atrás');

do $$ begin perform count(*) from pg_temp.cuotas('50000000-0000-0000-0000-000000000000', '2026-12-31', 24); end $$;
select ok(pg_temp.gaps('50000000-0000-0000-0000-000000000000') = 0
      and exists (select 1 from public.billing_cycles where household_id = '50000000-0000-0000-0000-000000000000' and starts_on = '2027-02-28')
      and exists (select 1 from public.billing_cycles where household_id = '50000000-0000-0000-0000-000000000000' and starts_on = '2027-03-31'), 'día 31 pasa bien por febrero');

do $$ begin perform private.ensure_cycle_for_date('60000000-0000-0000-0000-000000000000', '2026-12-02'); end $$;
update public.households set period_rule = '{"kind":"day_of_month","day":10}' where id = '60000000-0000-0000-0000-000000000000';
do $$ begin perform count(*) from pg_temp.cuotas('60000000-0000-0000-0000-000000000000', '2026-12-02', 6); end $$;
select ok(pg_temp.gaps('60000000-0000-0000-0000-000000000000') = 0
      and (select (starts_on, ends_on) = ('2026-12-25'::date, '2027-01-09'::date)
             from public.billing_cycles where household_id = '60000000-0000-0000-0000-000000000000' and seq = 1), 'al cambiar la regla, empalma sin huecos');
select throws_ok($$select private.ensure_cycle_for_date('60000000-0000-0000-0000-000000000000', '1900-01-01')$$, '22008', null, 'una fecha absurda se rechaza');
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select private.ensure_cycle_for_date('60000000-0000-0000-0000-000000000000', current_date)$$, '42501', null, 'la app no puede llamarla directo');

select * from finish();
rollback;
