-- Avisos push (entrega 1 — backend): encola avisos de tope del hogar y de pagos en
-- `private.notification_outbox` mediante triggers (sin funciones SQL de escritura invocables).
-- Los resúmenes vencidos sin confirmar se encolan y todo se despacha desde `send-notifications`.

create index if not exists notification_outbox_pending_idx
  on private.notification_outbox (id) where sent_at is null;

-- ---------------------------------------------------------------------------
-- Tope del hogar: avisa una vez por umbral y período cuando lo gastado común
-- alcanza o supera un umbral configurado (en el período en curso).
-- ---------------------------------------------------------------------------
create function private.enqueue_budget_notifications()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_budget     record;
  v_today      date;
  v_is_current boolean;
  v_spent      bigint;
  v_highest    smallint;
  v_threshold  smallint;
begin
  select b.amount_minor, b.thresholds
    into v_budget
    from public.budget_configs b
   where b.household_id = new.household_id
     and b.currency_code = new.currency_code;

  if not found or v_budget.amount_minor <= 0 then
    return new;
  end if;

  v_today := private.household_today(new.household_id);
  select exists (
    select 1 from public.billing_cycles c
     where c.id = new.cycle_id
       and c.starts_on <= v_today
       and v_today <= c.ends_on
  ) into v_is_current;

  if not v_is_current then
    return new;
  end if;

  select coalesce(sum(case when t.is_refund then -t.amount_minor else t.amount_minor end), 0)
    into v_spent
    from public.transactions t
   where t.household_id = new.household_id
     and t.cycle_id = new.cycle_id
     and t.currency_code = new.currency_code
     and t.scope = 'common'
     and t.deleted_at is null;

  select max(th)
    into v_highest
    from unnest(v_budget.thresholds) as th
   where v_spent::numeric * 100 >= v_budget.amount_minor::numeric * th;

  if v_highest is null then
    return new;
  end if;

  -- Si un gasto salta varios umbrales de golpe (ej. de 50% a 105%), marcamos los menores como ya
  -- superados para no mandar avisos repetidos ni atrasados, y solo encolamos el más alto.
  for v_threshold in
    select th from unnest(v_budget.thresholds) as th
     where th < v_highest
       and v_spent::numeric * 100 >= v_budget.amount_minor::numeric * th
  loop
    insert into private.notification_outbox (user_id, dedupe_key, payload, sent_at)
    select m.user_id,
           'budget:' || new.cycle_id::text || ':' || new.currency_code || ':' || v_threshold::text,
           jsonb_build_object(
             'type', 'budget',
             'threshold', v_threshold,
             'cycleId', new.cycle_id,
             'currencyCode', new.currency_code,
             'spentMinor', v_spent,
             'budgetMinor', v_budget.amount_minor,
             'route', '/(tabs)'
           ),
           now()
      from public.household_members m
     where m.household_id = new.household_id
       and m.status = 'active'
       and m.user_id is not null
       and m.notifications_enabled = true
    on conflict (user_id, dedupe_key) do nothing;
  end loop;

  insert into private.notification_outbox (user_id, dedupe_key, payload)
  select m.user_id,
         'budget:' || new.cycle_id::text || ':' || new.currency_code || ':' || v_highest::text,
         jsonb_build_object(
           'type', 'budget',
           'threshold', v_highest,
           'cycleId', new.cycle_id,
           'currencyCode', new.currency_code,
           'spentMinor', v_spent,
           'budgetMinor', v_budget.amount_minor,
           'route', '/(tabs)'
         )
    from public.household_members m
   where m.household_id = new.household_id
     and m.status = 'active'
     and m.user_id is not null
     and m.notifications_enabled = true
  on conflict (user_id, dedupe_key) do nothing;

  return new;
end $$;

revoke all on function private.enqueue_budget_notifications() from public, anon, authenticated;

create trigger transactions_budget_notifications
  after insert or update of amount_minor, scope, cycle_id, deleted_at, is_refund, currency_code
  on public.transactions
  for each row
  when (new.scope = 'common' and new.deleted_at is null)
  execute function private.enqueue_budget_notifications();

-- ---------------------------------------------------------------------------
-- Pagos: avisa al receptor cuando le registran un pago pendiente, y al pagador
-- cuando se lo confirman o rechazan.
-- ---------------------------------------------------------------------------
create function private.enqueue_payment_notifications()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_from_name     text;
  v_resolver_name text;
  v_target_id     uuid;
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    select m.display_name into v_from_name
      from public.household_members m where m.id = new.from_member_id;

    if private.needs_third_party(new.from_member_id, new.to_member_id) then
      insert into private.notification_outbox (user_id, dedupe_key, payload)
      select m.user_id,
             'payment:pending:' || new.id::text,
             jsonb_build_object(
               'type', 'payment_pending',
               'paymentId', new.id,
               'fromName', v_from_name,
               'amountMinor', new.amount_minor,
               'currencyCode', new.currency_code,
               'route', '/(tabs)/saldos'
             )
        from public.household_members m
       where m.household_id = new.household_id
         and m.status = 'active'
         and m.user_id is not null
         and m.notifications_enabled = true
         and m.id <> new.created_by_member_id
      on conflict (user_id, dedupe_key) do nothing;
      return new;
    end if;

    select case when m.status = 'active' and m.user_id is not null then m.id else m.guardian_member_id end
      into v_target_id
      from public.household_members m where m.id = new.to_member_id;

    if v_target_id is not null and v_target_id <> new.created_by_member_id then
      insert into private.notification_outbox (user_id, dedupe_key, payload)
      select m.user_id,
             'payment:pending:' || new.id::text,
             jsonb_build_object(
               'type', 'payment_pending',
               'paymentId', new.id,
               'fromName', v_from_name,
               'amountMinor', new.amount_minor,
               'currencyCode', new.currency_code,
               'route', '/(tabs)/saldos'
             )
        from public.household_members m
       where m.id = v_target_id
         and m.status = 'active'
         and m.user_id is not null
         and m.notifications_enabled = true
      on conflict (user_id, dedupe_key) do nothing;
    end if;

  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status in ('confirmed', 'rejected') then
    select m.display_name into v_resolver_name
      from public.household_members m where m.id = new.resolved_by_member_id;

    select case when m.status = 'active' and m.user_id is not null then m.id else m.guardian_member_id end
      into v_target_id
      from public.household_members m where m.id = new.from_member_id;

    if v_target_id is not null and v_target_id <> new.resolved_by_member_id then
      insert into private.notification_outbox (user_id, dedupe_key, payload)
      select m.user_id,
             'payment:' || new.status::text || ':' || new.id::text || ':' || new.version::text,
             jsonb_build_object(
               'type', 'payment_' || new.status::text,
               'paymentId', new.id,
               'resolverName', v_resolver_name,
               'amountMinor', new.amount_minor,
               'currencyCode', new.currency_code,
               'rejectionNote', new.rejection_note,
               'route', '/(tabs)/saldos'
             )
        from public.household_members m
       where m.id = v_target_id
         and m.status = 'active'
         and m.user_id is not null
         and m.notifications_enabled = true
      on conflict (user_id, dedupe_key) do nothing;
    end if;
  end if;

  return new;
end $$;

revoke all on function private.enqueue_payment_notifications() from public, anon, authenticated;

create trigger payments_notifications
  after insert or update of status on public.settlement_payments
  for each row execute function private.enqueue_payment_notifications();
