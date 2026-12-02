-- Resúmenes a demanda, confirmación y corrección de fechas.

-- El resumen anterior a otro: la inversa de private.next_statement.
create function private.previous_statement(p_closing jsonb, p_due jsonb, p_next_closes date, p_next_due date,
                                           out closes_on date, out due_on date)
language plpgsql immutable set search_path = '' as $$
begin
  closes_on := case when p_closing ->> 'kind' = 'manual' then (p_next_closes - interval '1 month')::date
                    else private.last_occurrence(p_closing, p_next_closes - 15) end;
  due_on := case when p_due ->> 'kind' = 'manual' then (p_next_due - interval '1 month')::date
                 else private.next_occurrence(p_due, closes_on) end;
  if due_on <= closes_on then
    due_on := closes_on + (p_next_due - p_next_closes);
  end if;
end $$;

-- El primer resumen que cierra ese día o después. Crea los que falten, uno por período y en
-- orden. Escribe: se llama en una instrucción propia.
create function private.ensure_statement(p_method uuid, p_date date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  m        public.payment_methods;
  hh       uuid;
  found_id uuid;
  edge     record;
  n        record;
  v_cycle  uuid;
begin
  select p.household_id into hh from public.payment_methods p where p.id = p_method;
  perform 1 from public.households h where h.id = hh for update;
  select * into m from public.payment_methods p where p.id = p_method for update;
  if m.id is null then
    raise exception 'El medio no existe' using errcode = 'P0002';
  end if;
  if m.closing_rule is null or not exists (select 1 from public.card_statements s where s.payment_method_id = m.id) then
    raise exception 'El medio no tiene resúmenes' using errcode = '23514';
  end if;

  for i in 0 .. 240 loop
    -- Hacia adelante, desde el último.
    select s.closes_on, s.due_on, c.seq into edge
      from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id
     where s.payment_method_id = m.id order by c.seq desc limit 1;
    if edge.closes_on < p_date then
      select * into n from private.next_statement(m.closing_rule, m.due_rule, edge.closes_on, edge.due_on);
      v_cycle := private.ensure_cycle_for_seq(hh, edge.seq + 1);
      insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
      values (hh, m.id, v_cycle, n.closes_on, n.due_on);
      continue;
    end if;
    -- Hacia atrás, desde el primero, si el anterior todavía alcanza esa fecha.
    select s.id, s.closes_on, s.due_on, c.seq into edge
      from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id
     where s.payment_method_id = m.id order by c.seq limit 1;
    select * into n from private.previous_statement(m.closing_rule, m.due_rule, edge.closes_on, edge.due_on);
    if n.closes_on >= p_date then
      v_cycle := private.ensure_cycle_for_seq(hh, edge.seq - 1);
      insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
      values (hh, m.id, v_cycle, n.closes_on, n.due_on);
      continue;
    end if;
    select s.id into found_id from public.card_statements s
     where s.payment_method_id = m.id and s.closes_on >= p_date order by s.closes_on limit 1;
    return found_id;
  end loop;
  raise exception 'La fecha está demasiado lejos' using errcode = 'datetime_field_overflow';
end $$;

-- Fecha los resúmenes de una cuenta quien la paga, su responsable o un administrador.
create function private.check_can_date(p_payer uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() and not coalesce(p_payer = any (private.my_represented_ids()), false) then
    raise exception 'Solo el titular, su responsable o un administrador' using errcode = '42501';
  end if;
end $$;

-- Resumen de mi hogar, si puedo fecharlo.
create function private.my_statement(p_statement uuid)
returns public.card_statements language plpgsql volatile security definer set search_path = '' as $$
declare
  s     public.card_statements;
  payer uuid;
begin
  perform private.require_member();
  perform 1 from public.households h where h.id = private.my_household_id() for update;
  select * into s from public.card_statements x
   where x.id = p_statement and x.household_id = private.my_household_id() for update;
  if not found then
    raise exception 'El resumen no existe' using errcode = 'P0002';
  end if;
  select p.payer_member_id into payer from public.payment_methods p where p.id = s.payment_method_id;
  perform private.check_can_date(payer);
  return s;
end $$;

-- Deja al menos tres resúmenes por vencer, para poder confirmarlos o corregirlos.
create function public.prepare_statements(p_method uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m       public.payment_methods;
  v_today date;
  v_last  date;
begin
  perform private.require_member();
  perform 1 from public.households h where h.id = private.my_household_id() for update;
  m := private.my_payment_method(p_method);
  perform private.check_can_date(m.payer_member_id);
  v_today := private.household_today(m.household_id);
  while (select count(*) from public.card_statements s where s.payment_method_id = m.id and s.due_on >= v_today) < 3 loop
    select max(s.closes_on) into v_last from public.card_statements s where s.payment_method_id = m.id;
    perform private.ensure_statement(m.id, v_last + 1);
  end loop;
end $$;

create function public.confirm_statement(p_statement uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.card_statements := private.my_statement(p_statement);
begin
  update public.card_statements x set status = 'confirmed' where x.id = s.id;
end $$;

-- Mover los consumos al corregir un cierre se agrega en la fase 3, cuando existen.
create function public.set_statement_dates(p_statement uuid, p_closes_on date, p_due_on date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s     public.card_statements := private.my_statement(p_statement);
  m     public.payment_methods;
  v_seq integer;
begin
  select c.seq into v_seq from public.billing_cycles c where c.id = s.cycle_id;
  if exists (select 1 from public.card_statements x join public.billing_cycles c on c.id = x.cycle_id
              where x.payment_method_id = s.payment_method_id
                and ((c.seq < v_seq and x.closes_on >= p_closes_on) or (c.seq > v_seq and x.closes_on <= p_closes_on))) then
    raise exception 'El cierre se cruza con el de otro resumen' using errcode = '23514';
  end if;
  update public.card_statements x
     set closes_on = p_closes_on, due_on = p_due_on, status = 'confirmed'
   where x.id = s.id;
  select * into m from public.payment_methods p where p.id = s.payment_method_id;
  if m.closing_rule is not null then
    perform private.redate_statements(m);
  end if;
end $$;

revoke all on function
  private.previous_statement(jsonb, jsonb, date, date), private.ensure_statement(uuid, date), private.my_statement(uuid),
  private.check_can_date(uuid), public.prepare_statements(uuid),
  public.confirm_statement(uuid), public.set_statement_dates(uuid, date, date)
from public, anon, authenticated;
grant execute on function public.prepare_statements(uuid), public.confirm_statement(uuid), public.set_statement_dates(uuid, date, date) to authenticated;
