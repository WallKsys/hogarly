-- Mover compras al corregir el cierre de un resumen.
-- security definer: quien corrige el cierre (titular o admin) puede no ver un consumo privado de
-- otro miembro en esa tarjeta. La función solo devuelve ids y números de cuota para que `api` cree
-- antes los resúmenes que falten; el disparador mueve las cuotas al actualizar `closes_on`.

create function private.purchases_between_closings(p_method uuid, p_after date, p_until date)
returns table (
  purchase_id uuid,
  first_installment smallint,
  statement_shift smallint,
  numbers smallint[]
)
language sql stable security definer set search_path = '' as $$
  select p.id,
         p.first_installment,
         p.statement_shift,
         array_agg(t.installment_number order by t.installment_number)
    from public.purchases p
    join public.transactions t on t.purchase_id = p.id and t.deleted_at is null
   where p.household_id = private.my_household_id()
     and p.payment_method_id = p_method
     and p.purchased_on > p_after
     and p.purchased_on <= p_until
   group by p.id, p.first_installment, p.statement_shift, p.purchased_on
   order by p.purchased_on, p.id;
$$;
revoke all on function private.purchases_between_closings(uuid, date, date) from public, anon, authenticated;
grant execute on function private.purchases_between_closings(uuid, date, date) to hogarly_api;

create function private.move_purchases_on_closing()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_seq       integer;
  v_earlier   boolean := new.closes_on < old.closes_on;
  v_after     date    := least(old.closes_on, new.closes_on);
  v_until     date    := greatest(old.closes_on, new.closes_on);
  p           record;
  v_first_seq integer;
begin
  select seq into v_seq from public.billing_cycles where id = new.cycle_id;

  for p in
    select pr.id, pr.first_installment, pr.statement_shift
      from public.purchases pr
     where pr.household_id = new.household_id
       and pr.payment_method_id = new.payment_method_id
       and pr.purchased_on > v_after
       and pr.purchased_on <= v_until
       and exists (
         select 1 from public.transactions t
          where t.purchase_id = pr.id and t.deleted_at is null
       )
     order by pr.purchased_on, pr.id
  loop
    if v_earlier and p.statement_shift = 1 then
      -- Ya estaba corrida al resumen siguiente: al adelantarse el cierre, queda ahí sin corrimiento.
      update public.purchases set statement_shift = 0 where id = p.id;
      continue;
    end if;

    v_first_seq := case when v_earlier then v_seq + 1 else v_seq + p.statement_shift end;

    update public.transactions t
       set cycle_id = s.cycle_id,
           statement_id = s.id
      from public.card_statements s
      join public.billing_cycles c on c.id = s.cycle_id
     where t.purchase_id = p.id
       and t.household_id = new.household_id
       and t.deleted_at is null
       and s.payment_method_id = new.payment_method_id
       and c.seq = v_first_seq + (t.installment_number - p.first_installment)
       and (t.cycle_id is distinct from s.cycle_id or t.statement_id is distinct from s.id);
  end loop;

  return null;
end $$;
revoke all on function private.move_purchases_on_closing() from public, anon, authenticated;

create trigger card_statements_move_purchases
  after update of closes_on on public.card_statements
  for each row when (old.closes_on is distinct from new.closes_on and new.status = 'confirmed')
  execute function private.move_purchases_on_closing();
