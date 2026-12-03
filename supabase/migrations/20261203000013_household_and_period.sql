-- Hogar y período pasan a `api` (createHousehold, updateHousehold, setPeriodRule, currentPeriod).
-- Las funciones SQL que reemplazan se van. private.ensure_cycle_for_date, ensure_cycle_for_seq,
-- add_cycle y las reglas de fecha quedan mientras las use save_payment_method (tarea 6).

-- ---------------------------------------------------------------------------
-- Crear un hogar. Antes de ser miembro quien llama no ve nada: cada paso tiene su política angosta.
-- ---------------------------------------------------------------------------
-- Un hogar sin ninguna fila de miembro (ni activa ni inactiva) es uno que se está creando en esta
-- misma transacción: los demás todavía no lo ven y, una vez creado, siempre tiene alguna.
create function private.household_has_members(p_household uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members m where m.household_id = p_household);
$$;
revoke all on function private.household_has_members(uuid) from public, anon, authenticated;
grant execute on function private.household_has_members(uuid) to hogarly_api;

-- Insertar un hogar solo si no tengo. El id lo genera la app; sin `returning` (no lo vería).
grant insert (id, name, currency_code, currency_exponent, time_zone, period_rule, default_visibility, split_basis)
  on public.households to hogarly_api;
create policy households_api_create on public.households for insert to hogarly_api
  with check ((select private.my_household_id()) is null);

-- Mi propia fila de administrador, solo en un hogar que todavía no tiene miembros.
grant insert (household_id, user_id, guardian_member_id, display_name, role, visibility, split_weight)
  on public.household_members to hogarly_api;
create policy members_api_create_founder on public.household_members for insert to hogarly_api
  with check (user_id = (select auth.uid()) and role = 'admin' and status = 'active' and kind = 'person'
              and not private.household_has_members(household_id));
-- Miembros sin conexión, si administro el hogar.
create policy members_api_insert_unconnected on public.household_members for insert to hogarly_api
  with check (household_id = (select private.my_household_id()) and (select private.is_admin())
              and user_id is null and kind = 'person');

-- Categorías y el medio efectivo, si administro.
grant insert (household_id, name) on public.categories to hogarly_api;
create policy categories_api_insert on public.categories for insert to hogarly_api
  with check (household_id = (select private.my_household_id()) and (select private.is_admin()));
grant insert (household_id, name, default_split_mode) on public.payment_methods to hogarly_api;
create policy methods_api_insert on public.payment_methods for insert to hogarly_api
  with check (household_id = (select private.my_household_id()) and (select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Datos del hogar y regla del período: solo `api`, solo si administro.
-- ---------------------------------------------------------------------------
revoke update on public.households from authenticated;
drop policy households_admin_update on public.households;
grant update (name, default_visibility, settlement_enabled, card_counting, time_zone, period_rule, split_basis)
  on public.households to hogarly_api;
-- USING deja bloquear la fila (select … for update) a cualquier miembro del hogar, para crear el
-- período que falta; WITH CHECK deja cambiarla solo a quien administra.
create policy households_api_update on public.households for update to hogarly_api
  using (id = (select private.my_household_id()))
  with check (id = (select private.my_household_id()) and (select private.is_admin()));

-- El control de period_rule (y de las reglas de un medio) usa esta función. Ya no escribe
-- authenticated: la necesita solo `api`.
revoke execute on function private.is_date_rule(jsonb, boolean) from authenticated;
grant execute on function private.is_date_rule(jsonb, boolean) to hogarly_api;

-- ---------------------------------------------------------------------------
-- Períodos: cualquier miembro los crea al pedir el de hoy; cambiar la regla los vuelve a fechar.
-- ---------------------------------------------------------------------------
grant insert (household_id, seq, starts_on, ends_on), update (starts_on, ends_on)
  on public.billing_cycles to hogarly_api;
create policy cycles_api_insert on public.billing_cycles for insert to hogarly_api
  with check (household_id = (select private.my_household_id()));
create policy cycles_api_update on public.billing_cycles for update to hogarly_api
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

-- ---------------------------------------------------------------------------
-- Las funciones SQL reemplazadas.
-- ---------------------------------------------------------------------------
drop function public.create_household(text, text, smallint, text, jsonb, public.visibility,
  public.split_basis, text, numeric, jsonb, text[], text);
drop function public.set_period_rule(jsonb);
drop function public.current_period();
