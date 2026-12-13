-- Permite que `hogarly_api` borre el token push del usuario que cierra sesión,
-- evitando choques de RLS si otra cuenta entra en el mismo celular.
grant delete on public.push_tokens to hogarly_api;

create policy push_tokens_api_delete on public.push_tokens for delete to hogarly_api
  using (user_id = auth.uid());
