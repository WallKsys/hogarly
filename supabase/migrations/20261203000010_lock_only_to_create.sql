-- Leer no bloquea el hogar: se bloquea solo si hay que crear el período de hoy o un resumen.
-- Lo que ya existe se lee sin esperar; la creación vuelve a mirar con el hogar bloqueado.

create or replace function public.current_period()
returns table (starts_on date, ends_on date) language plpgsql security definer set search_path = '' as $$
declare
  hh      uuid;
  v_today date;
  v_cycle uuid;
begin
  perform private.require_member();
  hh := private.my_household_id();
  v_today := private.household_today(hh);
  return query select c.starts_on, c.ends_on from public.billing_cycles c
                where c.household_id = hh and v_today between c.starts_on and c.ends_on;
  if found then return; end if;
  v_cycle := private.ensure_cycle_for_date(hh, v_today);
  return query select c.starts_on, c.ends_on from public.billing_cycles c where c.id = v_cycle;
end $$;

create or replace function public.prepare_statements(p_method uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m       public.payment_methods;
  v_today date;
  v_last  date;
begin
  perform private.require_member();
  select * into m from public.payment_methods p where p.id = p_method and p.household_id = private.my_household_id();
  if not found then
    raise exception 'El medio no existe' using errcode = 'P0002';
  end if;
  perform private.check_can_date(m.payer_member_id);
  v_today := private.household_today(m.household_id);
  if (select count(*) from public.card_statements s where s.payment_method_id = m.id and s.due_on >= v_today) >= 3 then
    return;
  end if;
  perform 1 from public.households h where h.id = m.household_id for update;
  m := private.my_payment_method(p_method);
  perform private.check_can_date(m.payer_member_id);
  while (select count(*) from public.card_statements s where s.payment_method_id = m.id and s.due_on >= v_today) < 3 loop
    select max(s.closes_on) into v_last from public.card_statements s where s.payment_method_id = m.id;
    perform private.ensure_statement(m.id, v_last + 1);
  end loop;
end $$;
