-- Elegir y corregir la moneda (entrega 2): cada ocurrencia de un fijo guarda la suya, para que lo confirmado o
-- salteado no cambie de moneda con el fijo, y una vista dice qué monedas usa el hogar para sugerirlas.

alter table public.recurring_occurrences add column currency_code char(3);
-- Rellenar no es un cambio de nadie: sin avisar por Realtime.
alter table public.recurring_occurrences disable trigger user;
update public.recurring_occurrences o set currency_code = r.currency_code
  from public.recurring_expenses r where r.id = o.recurring_id;
alter table public.recurring_occurrences enable trigger user;
alter table public.recurring_occurrences alter column currency_code set not null;
alter table public.recurring_occurrences
  add constraint recurring_occurrences_currency_code_check check (currency_code ~ '^[A-Z]{3}$');
grant insert (currency_code), update (currency_code) on public.recurring_occurrences to hogarly_api;

create function private.default_occurrence_currency()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.currency_code is null then
    select r.currency_code into new.currency_code from public.recurring_expenses r where r.id = new.recurring_id;
  end if;
  return new;
end $$;
revoke all on function private.default_occurrence_currency() from public, anon, authenticated;
create trigger recurring_occurrences_currency before insert on public.recurring_occurrences
  for each row execute function private.default_occurrence_currency();

-- security_invoker: cada quien ve las monedas de lo que la RLS le deja ver, y ninguna más.
create view public.household_currencies with (security_invoker = true) as
  select currency_code from public.transactions where deleted_at is null
  union
  select currency_code from public.recurring_expenses;
revoke all on public.household_currencies from public, anon, authenticated;
grant select on public.household_currencies to authenticated;
