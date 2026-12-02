begin;
select plan(10);

select is(private.resolve_date_rule('{"kind":"week_of_month","week":"1","weekday":4}', d::date), e::date, 'primer jueves ' || e)
  from (values ('2026-12-15','2026-12-03'), ('2027-01-01','2027-01-07'),
               ('2027-02-01','2027-02-04'), ('2027-05-31','2027-05-06')) v(d, e);
select is(private.resolve_date_rule('{"kind":"day_of_month","day":31}', '2027-02-10'), '2027-02-28'::date, 'día 31 en febrero');
select is(private.resolve_date_rule('{"kind":"week_of_month","week":"last","weekday":5}', '2026-12-01'), '2026-12-25'::date, 'último viernes dic 2026');
select is(private.next_occurrence('{"kind":"week_of_month","week":"2","weekday":3}', '2026-12-03'), '2026-12-09'::date, 'vence miércoles semana 2');
select is(private.next_occurrence('{"kind":"week_of_month","week":"1","weekday":3}', '2026-12-24'), '2027-01-06'::date, 'vencimiento pasa al mes siguiente');
select is(count(*), 0::bigint, 'semana/día siempre cae en su rango, 40 años')
  from (select private.resolve_date_rule(jsonb_build_object('kind','week_of_month','week',w,'weekday',wd), m::date) r, w, wd, m::date m
          from generate_series('2020-01-01'::date, '2059-12-01', '1 month') m,
               unnest(array['1','2','3','4','last']) w, generate_series(1, 7) wd) x
 where extract(isodow from r) <> wd or date_trunc('month', r) <> date_trunc('month', m)
    or (w <> 'last' and (extract(day from r) - 1)::int / 7 <> w::int - 1)
    or (w = 'last' and r <= (date_trunc('month', m) + interval '1 month')::date - 8);
select ok(not private.is_date_rule('{"kind":"day_of_month"}', true)
      and not private.is_date_rule('{}', true)
      and not private.is_date_rule('{"kind":"manual"}', false), 'reglas inválidas se rechazan');

select * from finish();
rollback;
