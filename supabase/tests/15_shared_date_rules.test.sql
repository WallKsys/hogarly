-- Generado por scripts/build-shared-cases.mjs. No editar a mano.
begin;
select plan(12);

select is(private.resolve_date_rule('{"kind":"week_of_month","week":"1","weekday":4}', '2026-12-15'), '2026-12-03'::date, 'resolveDateRule 2026-12-15');
select is(private.resolve_date_rule('{"kind":"week_of_month","week":"1","weekday":4}', '2027-01-01'), '2027-01-07'::date, 'resolveDateRule 2027-01-01');
select is(private.resolve_date_rule('{"kind":"week_of_month","week":"1","weekday":4}', '2027-02-01'), '2027-02-04'::date, 'resolveDateRule 2027-02-01');
select is(private.resolve_date_rule('{"kind":"week_of_month","week":"1","weekday":4}', '2027-05-31'), '2027-05-06'::date, 'resolveDateRule 2027-05-31');
select is(private.resolve_date_rule('{"kind":"day_of_month","day":31}', '2027-02-10'), '2027-02-28'::date, 'resolveDateRule 2027-02-10');
select is(private.resolve_date_rule('{"kind":"week_of_month","week":"last","weekday":5}', '2026-12-01'), '2026-12-25'::date, 'resolveDateRule 2026-12-01');
select is(private.next_occurrence('{"kind":"week_of_month","week":"2","weekday":3}', '2026-12-03'), '2026-12-09'::date, 'nextOccurrence 2026-12-03');
select is(private.next_occurrence('{"kind":"week_of_month","week":"1","weekday":3}', '2026-12-24'), '2027-01-06'::date, 'nextOccurrence 2026-12-24');
select is(private.next_occurrence('{"kind":"day_of_month","day":25}', '2026-12-25'), '2027-01-25'::date, 'nextOccurrence 2026-12-25');
select is(private.last_occurrence('{"kind":"day_of_month","day":25}', '2026-12-25'), '2026-12-25'::date, 'lastOccurrence 2026-12-25');
select is(private.last_occurrence('{"kind":"day_of_month","day":25}', '2026-12-02'), '2026-11-25'::date, 'lastOccurrence 2026-12-02');
select is(private.last_occurrence('{"kind":"day_of_month","day":25}', '2027-01-10'), '2026-12-25'::date, 'lastOccurrence 2027-01-10');

select * from finish();
rollback;
