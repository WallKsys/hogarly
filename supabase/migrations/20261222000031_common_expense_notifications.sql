-- Avisos push unificados por gasto común: al crear un gasto común (o confirmar un fijo común),
-- avisa a los demás miembros activos del hogar incluyendo el % actual del tope del período.
-- Quien cargó el gasto también recibe el aviso si el acumulado alcanzó 75% o más del tope.
-- Editar un gasto ya cargado o cargar un gasto personal/privado no genera aviso.

drop trigger if exists transactions_budget_notifications on public.transactions;

create or replace function private.enqueue_budget_notifications()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_budget_minor  bigint;
  v_today         date;
  v_is_current    boolean;
  v_spent         bigint;
  v_pct           integer;
  v_actor_name    text;
  v_label         text;
  v_dedupe_key    text;
  v_payload       jsonb;
begin
  -- Solo al crear un gasto común (no reintegros). En compras en cuotas, avisa una sola vez (cuota 1).
  if new.is_refund or (new.installment_number is not null and new.installment_number > 1) then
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
    select b.amount_minor
      into v_budget_minor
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
    end if;
  end if;

  v_dedupe_key := 'expense:common:' || coalesce(new.purchase_id, new.id)::text;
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
    'route', '/(tabs)'
  );

  insert into private.notification_outbox (user_id, dedupe_key, payload)
  select m.user_id, v_dedupe_key, v_payload
    from public.household_members m
   where m.household_id = new.household_id
     and m.status = 'active'
     and m.user_id is not null
     and m.notifications_enabled = true
     and (
       m.id <> new.created_by_member_id
       or (v_pct is not null and v_pct >= 75)
     )
  on conflict (user_id, dedupe_key) do nothing;

  return new;
end $$;

create trigger transactions_budget_notifications
  after insert on public.transactions
  for each row
  when (new.scope = 'common' and new.deleted_at is null and not new.is_refund)
  execute function private.enqueue_budget_notifications();
