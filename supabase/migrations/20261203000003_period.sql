-- Cambiar cuándo empieza el período. El que está en curso y los pasados no se tocan; los
-- futuros se vuelven a fechar en orden, con la misma cuenta que private.add_cycle.
create function public.set_period_rule(p_rule jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  hh      uuid;
  v_today date;
  last_on date;
  c       record;
begin
  perform private.require_admin();
  hh := private.my_household_id();
  v_today := private.household_today(hh);
  -- Antes de cambiar la regla: el período en curso es el de la anterior.
  perform private.ensure_cycle_for_date(hh, v_today);
  update public.households h set period_rule = p_rule where h.id = hh;

  select x.ends_on into last_on from public.billing_cycles x
   where x.household_id = hh and v_today between x.starts_on and x.ends_on;
  for c in select x.id from public.billing_cycles x
            where x.household_id = hh and x.starts_on > v_today order by x.seq loop
    update public.billing_cycles x
       set starts_on = last_on + 1, ends_on = private.next_occurrence(p_rule, last_on + 15) - 1
     where x.id = c.id
    returning x.ends_on into last_on;
  end loop;
end $$;

revoke all on function public.set_period_rule(jsonb) from public, anon, authenticated;
grant execute on function public.set_period_rule(jsonb) to authenticated;
