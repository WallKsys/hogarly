-- Categorías, tope y avisos pasan a `api` (saveCategory, archiveCategory, setBudget, savePushToken).
-- Eran lo último que la app escribía directo: desde acá authenticated solo lee, y toda escritura
-- pasa por hogarly_api con su lista cerrada de permisos (250_closed_permissions la controla).

-- ---------------------------------------------------------------------------
-- La app pierde toda escritura. Quitar el permiso de tabla quita también el de cada columna.
-- ---------------------------------------------------------------------------
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
drop policy categories_admin_insert on public.categories;
drop policy categories_admin_update on public.categories;
drop policy budget_admin_write on public.budget_configs;
drop policy push_tokens_own on public.push_tokens;

-- ---------------------------------------------------------------------------
-- Categorías: si administro, en mi hogar (como hasta ahora la app). El nombre activo no se repite
-- (índice categories_active_name); archivar lo libera.
-- ---------------------------------------------------------------------------
grant insert (icon), update (name, icon, archived_at) on public.categories to hogarly_api;
create policy categories_api_update on public.categories for update to hogarly_api
  using (household_id = (select private.my_household_id()) and (select private.is_admin()))
  with check (household_id = (select private.my_household_id()));

-- ---------------------------------------------------------------------------
-- Tope del hogar: si administro, el de mi hogar.
-- ---------------------------------------------------------------------------
grant insert (household_id, amount_minor, thresholds), update (amount_minor, thresholds)
  on public.budget_configs to hogarly_api;
create policy budget_api_insert on public.budget_configs for insert to hogarly_api
  with check (household_id = (select private.my_household_id()) and (select private.is_admin()));
create policy budget_api_update on public.budget_configs for update to hogarly_api
  using (household_id = (select private.my_household_id()) and (select private.is_admin()))
  with check (household_id = (select private.my_household_id()));

-- ---------------------------------------------------------------------------
-- Tokens de avisos: cada uno ve y guarda solo los suyos. El usuario lo pone la base desde la
-- sesión: `api` no puede escribir esa columna.
-- ---------------------------------------------------------------------------
alter table public.push_tokens alter column user_id set default auth.uid();
create policy push_tokens_read on public.push_tokens for select to authenticated
  using (user_id = (select auth.uid()));
grant insert (token, platform, updated_at), update (platform, updated_at) on public.push_tokens to hogarly_api;
create policy push_tokens_api_insert on public.push_tokens for insert to hogarly_api
  with check (user_id = (select auth.uid()));
create policy push_tokens_api_update on public.push_tokens for update to hogarly_api
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
