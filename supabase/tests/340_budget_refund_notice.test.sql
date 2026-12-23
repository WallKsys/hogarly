-- El aviso de tope cuenta los reintegros como lo que son: importes negativos que bajan lo gastado.
-- Antes los restaba otra vez, así que un reintegro subía el gastado y los avisos seguían diciendo que se pasaron.
begin;
select plan(3);
select tests.seed_home();
select set_config('t.today', private.household_today('10000000-0000-0000-0000-000000000000')::text, true);
select tests.as_owner();

insert into public.budget_configs (household_id, currency_code, amount_minor, thresholds)
values ('10000000-0000-0000-0000-000000000000', 'ARS', 10000, '{75,90,100}');

create function pg_temp.charge(p_purchase uuid, p_amount bigint, p_refund boolean) returns void language sql as $$
  insert into public.purchases (id, household_id, payment_method_id, purchased_on, created_by_member_id)
  values (p_purchase, '10000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000',
          current_setting('t.today')::date, '1a000000-0000-0000-0000-000000000000');
  insert into public.transactions (household_id, purchase_id, cycle_id, category_id, payment_method_id, paid_by_member_id,
    purchased_on, amount_minor, is_refund, scope, visibility, created_by_member_id)
  values ('10000000-0000-0000-0000-000000000000', p_purchase, 'c0000000-0000-0000-0000-000000000000',
          'ca000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000',
          '1a000000-0000-0000-0000-000000000000', current_setting('t.today')::date,
          p_amount, p_refund, 'common', 'open', '1a000000-0000-0000-0000-000000000000');
$$;

select pg_temp.charge('f0000000-0000-0000-0000-0000000000a1', 15000, false);
select pg_temp.charge('f0000000-0000-0000-0000-0000000000a2', -6000, true);
select pg_temp.charge('f0000000-0000-0000-0000-0000000000a3', 100, false);

select is((select count(*)::int from private.notification_outbox
            where dedupe_key = 'expense:common:f0000000-0000-0000-0000-0000000000a1'
              and (payload->>'pct')::int = 150), 3, 'el gasto que pasa el tope avisa con 150 %');
select is((select count(*)::int from private.notification_outbox
            where dedupe_key = 'expense:common:f0000000-0000-0000-0000-0000000000a2'), 0, 'el reintegro no avisa');
select is((select max((payload->>'pct')::int) from private.notification_outbox
            where dedupe_key = 'expense:common:f0000000-0000-0000-0000-0000000000a3'), 91,
  'después del reintegro el aviso cuenta 91 % (9 100 de 10 000), no 211 %');

select * from finish();
rollback;
