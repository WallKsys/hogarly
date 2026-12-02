-- Generado por scripts/build-shared-cases.mjs. No editar a mano.
begin;
select plan(20);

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
select is((select closes_on || '/' || due_on from private.next_statement('{"kind":"week_of_month","week":"1","weekday":4}', '{"kind":"week_of_month","week":"2","weekday":3}', '2026-12-03', '2026-12-09')), '2027-01-07/2027-01-13', 'primer jueves, vence el miércoles de la segunda semana');
select is((select closes_on || '/' || due_on from private.next_statement('{"kind":"day_of_month","day":25}', '{"kind":"day_of_month","day":5}', '2026-11-25', '2026-12-05')), '2026-12-25/2027-01-05', 'vence al mes siguiente');
select is((select closes_on || '/' || due_on from private.next_statement('{"kind":"day_of_month","day":31}', '{"kind":"day_of_month","day":10}', '2027-01-31', '2027-02-10')), '2027-02-28/2027-03-10', 'día 31 en febrero');
select is((select closes_on || '/' || due_on from private.next_statement('{"kind":"manual"}', '{"kind":"manual"}', '2027-01-31', '2027-02-12')), '2027-02-28/2027-03-12', 'a mano, un mes después');
select is((select closes_on || '/' || due_on from private.next_statement('{"kind":"day_of_month","day":20}', '{"kind":"day_of_month","day":5}', '2026-12-20', '2027-01-05')), '2027-01-20/2027-02-05', 'diciembre a enero');
select is((select closes_on || '/' || due_on from private.next_statement('{"kind":"week_of_month","week":"1","weekday":4}', '{"kind":"manual"}', '2026-12-03', '2026-12-05')), '2027-01-07/2027-01-09', 'vencimiento a mano que quedaría antes del cierre');
select is((select closes_on || '/' || due_on from private.next_statement('{"kind":"day_of_month","day":25}', '{"kind":"day_of_month","day":5}', '2026-12-23', '2027-01-05')), '2027-01-25/2027-02-05', 'cierre corregido unos días antes');
select is((select closes_on || '/' || due_on from private.next_statement('{"kind":"week_of_month","week":"last","weekday":5}', '{"kind":"day_of_month","day":6}', '2026-12-25', '2027-01-06')), '2027-01-29/2027-02-06', 'último viernes en un mes con cinco');

select * from finish();
rollback;
