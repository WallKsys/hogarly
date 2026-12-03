-- Las reglas de fecha están solo en TypeScript (src/domain/dateRule.ts, con shared-cases). La base
-- conserva el control de su forma, que usan las restricciones de hogares, medios y fijos.
begin;
select plan(4);

select ok(private.is_date_rule('{"kind":"day_of_month","day":31}', false)
      and private.is_date_rule('{"kind":"week_of_month","week":"last","weekday":7}', false), 'reglas válidas');
select ok(private.is_date_rule('{"kind":"manual"}', true), 'a mano, para cierres y vencimientos');
select ok(not private.is_date_rule('{"kind":"day_of_month"}', true)
      and not private.is_date_rule('{}', true)
      and not private.is_date_rule('{"kind":"day_of_month","day":32}', true)
      and not private.is_date_rule('{"kind":"week_of_month","week":"5","weekday":1}', true), 'reglas inválidas se rechazan');
select ok(not private.is_date_rule('{"kind":"manual"}', false), 'el período nunca es a mano');

select * from finish();
rollback;
