-- Avisos de gasto común según los umbrales del hogar, y también para compras que arrancan en una
-- cuota que no es la primera (antes se descartaba toda cuota mayor que 1 y esas no avisaban nunca).
create or replace function private.enqueue_budget_notifications()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_budget_minor  bigint;
  v_thresholds    smallint[];
  v_first_at      integer;
  v_first         smallint;
  v_today         date;
  v_is_current    boolean;
  v_spent         bigint;
  v_pct           integer;
  v_actor_name    text;
  v_label         text;
  v_payload       jsonb;
begin
  -- Solo al crear un gasto común (no reintegros). En cuotas avisa una vez: por la primera que se carga.
  if new.is_refund then
    return new;
  end if;
  select p.first_installment into v_first from public.purchases p where p.id = new.purchase_id;
  if coalesce(new.installment_number, 1) > coalesce(v_first, 1) then
    return new;
  end if;

  select coalesce(nullif(btrim(new.concept), ''), c.name, 'Gasto')
    into v_label
    from public.categories c
   where c.id = new.category_id;

  if v_label is null then
    v_label := coalesce(nullif(btrim(new.concept), ''), 'Gasto');
  end if;

  select m.display_name
    into v_actor_name
    from public.household_members m
   where m.id = new.created_by_member_id;

  v_today := private.household_today(new.household_id);
  select exists (
    select 1 from public.billing_cycles c
     where c.id = new.cycle_id
       and c.starts_on <= v_today
       and v_today <= c.ends_on
  ) into v_is_current;

  if v_is_current then
    select b.amount_minor, b.thresholds
      into v_budget_minor, v_thresholds
      from public.budget_configs b
     where b.household_id = new.household_id
       and b.currency_code = new.currency_code;

    if v_budget_minor is not null and v_budget_minor > 0 then
      select coalesce(sum(case when t.is_refund then -t.amount_minor else t.amount_minor end), 0)
        into v_spent
        from public.transactions t
       where t.household_id = new.household_id
         and t.cycle_id = new.cycle_id
         and t.currency_code = new.currency_code
         and t.scope = 'common'
         and t.deleted_at is null;

      v_pct := greatest(0, floor((v_spent::numeric * 100) / v_budget_minor::numeric)::integer);
      select min(th) into v_first_at from unnest(v_thresholds) as th;
    end if;
  end if;

  v_payload := jsonb_build_object(
    'type', 'common_expense',
    'transactionId', new.id,
    'actorName', coalesce(v_actor_name, 'Alguien'),
    'label', v_label,
    'amountMinor', new.amount_minor,
    'currencyCode', new.currency_code,
    'spentMinor', v_spent,
    'budgetMinor', v_budget_minor,
    'pct', v_pct,
    'thresholds', to_jsonb(v_thresholds),
    'route', '/(tabs)'
  );

  insert into private.notification_outbox (user_id, dedupe_key, payload)
  select m.user_id, 'expense:common:' || coalesce(new.purchase_id, new.id)::text, v_payload
    from public.household_members m
   where m.household_id = new.household_id
     and m.status = 'active'
     and m.user_id is not null
     and m.notifications_enabled = true
     -- A quien cargó, solo desde el primer umbral de su hogar.
     and (m.id <> new.created_by_member_id or v_pct >= v_first_at)
  on conflict (user_id, dedupe_key) do nothing;

  return new;
end $$;
