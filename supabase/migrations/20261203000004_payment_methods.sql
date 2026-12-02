-- Medios de pago y tarjetas.

-- Resumen que sigue a otro. Con regla, el cierre es el primero al menos 15 días después (como
-- los períodos); a mano, un mes después. El vencimiento es el primero posterior al cierre; a
-- mano, un mes después del anterior, o a la misma distancia si así quedara antes del cierre.
create function private.next_statement(p_closing jsonb, p_due jsonb, p_last_closes date, p_last_due date,
                                       out closes_on date, out due_on date)
language plpgsql immutable set search_path = '' as $$
begin
  closes_on := case when p_closing ->> 'kind' = 'manual' then (p_last_closes + interval '1 month')::date
                    else private.next_occurrence(p_closing, p_last_closes + 14) end;
  due_on := case when p_due ->> 'kind' = 'manual' then (p_last_due + interval '1 month')::date
                 else private.next_occurrence(p_due, closes_on) end;
  if due_on <= closes_on then
    due_on := closes_on + (p_last_due - p_last_closes);
  end if;
end $$;

create function private.first_due(p_due jsonb, p_closes date)
returns date language sql immutable set search_path = '' as $$
  select case when p_due ->> 'kind' = 'manual' then p_closes + 10 else private.next_occurrence(p_due, p_closes) end;
$$;

-- Alguien a quien se le puede asignar un gasto: persona activa de mi hogar.
create function private.check_active_person(p_member uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  m public.household_members := private.my_household_member(p_member);
begin
  if m.status <> 'active' or m.kind <> 'person' then
    raise exception 'Tiene que ser una persona activa del hogar' using errcode = '23514';
  end if;
end $$;

-- Medio de mi hogar, bloqueado.
create function private.my_payment_method(p_method uuid)
returns public.payment_methods language plpgsql volatile security definer set search_path = '' as $$
declare
  found_row public.payment_methods;
begin
  select * into found_row from public.payment_methods p
   where p.id = p_method and p.household_id = private.my_household_id() for update;
  if not found then
    raise exception 'El medio no existe' using errcode = 'P0002';
  end if;
  return found_row;
end $$;

-- Vuelve a fechar los resúmenes estimados que todavía no cerraron y vienen después del último
-- confirmado, sin cambiar su período.
create function private.redate_statements(p_method public.payment_methods)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_today date := private.household_today(p_method.household_id);
  ids     uuid[];
  prev    record;
  n       record;
  s_id    uuid;
begin
  select array_agg(s.id order by c.seq) into ids
    from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id
   where s.payment_method_id = p_method.id and s.status = 'estimated' and s.closes_on > v_today
     and c.seq > coalesce((select max(c2.seq) from public.card_statements s2
                             join public.billing_cycles c2 on c2.id = s2.cycle_id
                            where s2.payment_method_id = p_method.id and s2.status = 'confirmed'), -2147483648);
  if ids is null then return; end if;

  -- Se corren lejos primero: una fecha nueva puede ser la vieja del siguiente.
  update public.card_statements s set closes_on = s.closes_on + 100000, due_on = s.due_on + 100000 where s.id = any (ids);
  foreach s_id in array ids loop
    select s.closes_on, s.due_on into prev
      from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id
     where s.payment_method_id = p_method.id
       and c.seq < (select c2.seq from public.card_statements s2 join public.billing_cycles c2 on c2.id = s2.cycle_id where s2.id = s_id)
     order by c.seq desc limit 1;
    if found then
      select * into n from private.next_statement(p_method.closing_rule, p_method.due_rule, prev.closes_on, prev.due_on);
    else
      select x.closes_on, private.first_due(p_method.due_rule, x.closes_on) as due_on into n
        from (select case when p_method.closing_rule ->> 'kind' = 'manual' then s.closes_on - 100000
                          else private.next_occurrence(p_method.closing_rule, v_today) end as closes_on
                from public.card_statements s where s.id = s_id) x;
    end if;
    update public.card_statements s set closes_on = n.closes_on, due_on = n.due_on where s.id = s_id;
  end loop;
end $$;

create function public.save_payment_method(
  p_id uuid, p_name text, p_payer uuid, p_split_mode public.split_mode, p_assigned uuid,
  p_installments boolean, p_closing_rule jsonb, p_due_rule jsonb,
  p_first_closes_on date, p_first_cycle_offset smallint
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  hh      uuid;
  old_row public.payment_methods;
  new_row public.payment_methods;
  payer   public.household_members;
  v_cycle uuid;
  v_seq   integer;
begin
  perform private.require_admin();
  hh := private.my_household_id();
  if p_id is not null then
    old_row := private.my_payment_method(p_id);
    if old_row.archived_at is not null then
      raise exception 'El medio está archivado' using errcode = '23514';
    end if;
  end if;
  if p_payer is not null then
    payer := private.my_household_member(p_payer);
    if payer.status <> 'active' then
      raise exception 'Quien paga ya no está en el hogar' using errcode = '23514';
    end if;
  elsif p_closing_rule is not null then
    raise exception 'Una cuenta con cierre necesita quién la pague' using errcode = '23514';
  end if;
  if p_assigned is not null then
    perform private.check_active_person(p_assigned);
  end if;

  if p_id is null then
    -- Un reintento después de una respuesta perdida no lo crea dos veces.
    if exists (select 1 from public.payment_methods p
                where p.household_id = hh and p.archived_at is null and lower(p.name) = lower(btrim(p_name))) then
      raise exception 'Ya hay un medio con ese nombre' using errcode = '23505';
    end if;
    insert into public.payment_methods (household_id, name, payer_member_id, default_split_mode, assigned_member_id,
                                        allows_installments, closing_rule, due_rule)
    values (hh, btrim(p_name), p_payer, p_split_mode, p_assigned, p_installments, p_closing_rule, p_due_rule)
    returning * into new_row;
  else
    update public.payment_methods p
       set name = btrim(p_name), payer_member_id = p_payer, default_split_mode = p_split_mode, assigned_member_id = p_assigned,
           allows_installments = p_installments, closing_rule = p_closing_rule, due_rule = p_due_rule
     where p.id = p_id
    returning * into new_row;
  end if;

  if new_row.closing_rule is null then
    delete from public.card_statements s
     where s.payment_method_id = new_row.id and s.status = 'estimated'
       and not exists (select 1 from public.transactions t where t.statement_id = s.id);
  elsif not exists (select 1 from public.card_statements s where s.payment_method_id = new_row.id) then
    if p_first_closes_on is null or p_first_cycle_offset is null or p_first_cycle_offset not between -1 and 2 then
      raise exception 'Hace falta la fecha del primer cierre y su período' using errcode = '22023';
    end if;
    v_cycle := private.ensure_cycle_for_date(hh, p_first_closes_on);
    select c.seq into v_seq from public.billing_cycles c where c.id = v_cycle;
    v_cycle := private.ensure_cycle_for_seq(hh, v_seq + p_first_cycle_offset);
    insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
    values (hh, new_row.id, v_cycle, p_first_closes_on, private.first_due(new_row.due_rule, p_first_closes_on));
  elsif (old_row.closing_rule, old_row.due_rule) is distinct from (new_row.closing_rule, new_row.due_rule) then
    perform private.redate_statements(new_row);
  end if;
  return new_row.id;
end $$;

create function public.save_card(p_id uuid, p_method uuid, p_holder uuid, p_label text,
                                 p_split_mode public.split_mode, p_assigned uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  m        public.payment_methods;
  old_card public.payment_cards;
  v_label  text := nullif(btrim(p_label), '');
  new_id   uuid;
begin
  perform private.require_admin();
  m := private.my_payment_method(p_method);
  if m.archived_at is not null then
    raise exception 'El medio está archivado' using errcode = '23514';
  end if;
  perform private.check_active_person(p_holder);
  if p_assigned is not null then
    perform private.check_active_person(p_assigned);
  end if;
  if p_id is null then
    if exists (select 1 from public.payment_cards c
                where c.payment_method_id = m.id and c.archived_at is null and c.holder_member_id = p_holder
                  and lower(c.label) is not distinct from lower(v_label)) then
      raise exception 'Esa tarjeta ya está' using errcode = '23505';
    end if;
    insert into public.payment_cards (household_id, payment_method_id, holder_member_id, label, split_mode, assigned_member_id)
    values (m.household_id, m.id, p_holder, v_label, p_split_mode, p_assigned)
    returning id into new_id;
    return new_id;
  end if;
  select * into old_card from public.payment_cards c where c.id = p_id and c.household_id = m.household_id for update;
  if not found then
    raise exception 'La tarjeta no existe' using errcode = 'P0002';
  elsif old_card.payment_method_id <> m.id then
    raise exception 'Una tarjeta no cambia de medio' using errcode = '22023';
  elsif old_card.archived_at is not null then
    raise exception 'La tarjeta está archivada' using errcode = '23514';
  end if;
  update public.payment_cards c
     set holder_member_id = p_holder, label = v_label, split_mode = p_split_mode, assigned_member_id = p_assigned
   where c.id = p_id;
  return p_id;
end $$;

create function public.archive_card(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.payment_cards c set archived_at = coalesce(c.archived_at, now())
   where c.id = p_id and c.household_id = private.my_household_id();
  if not found then
    raise exception 'La tarjeta no existe' using errcode = 'P0002';
  end if;
end $$;

create function public.archive_payment_method(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.payment_methods;
begin
  perform private.require_admin();
  m := private.my_payment_method(p_id);
  update public.payment_cards c set archived_at = now() where c.payment_method_id = m.id and c.archived_at is null;
  update public.payment_methods p set archived_at = now() where p.id = m.id and p.archived_at is null;
end $$;

revoke all on function
  private.next_statement(jsonb, jsonb, date, date), private.first_due(jsonb, date), private.check_active_person(uuid),
  private.my_payment_method(uuid), private.redate_statements(public.payment_methods),
  public.save_payment_method(uuid, text, uuid, public.split_mode, uuid, boolean, jsonb, jsonb, date, smallint),
  public.save_card(uuid, uuid, uuid, text, public.split_mode, uuid), public.archive_payment_method(uuid), public.archive_card(uuid)
from public, anon, authenticated;
grant execute on function
  public.save_payment_method(uuid, text, uuid, public.split_mode, uuid, boolean, jsonb, jsonb, date, smallint),
  public.save_card(uuid, uuid, uuid, text, public.split_mode, uuid), public.archive_payment_method(uuid), public.archive_card(uuid)
to authenticated;
