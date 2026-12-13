-- Análisis necesita saber si el hogar es abierto por completo (la misma condición que "Para saldar
-- todo") antes de mostrar las cuentas entre otras personas. Solo devuelve sí o no.
create function public.household_is_open()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.household_is_open();
$$;
revoke all on function public.household_is_open() from public, anon;
grant execute on function public.household_is_open() to authenticated, hogarly_api;
