-- Los errores que la app informa (se leen desde el panel). `api` solo puede insertar, y a nombre de
-- quien llama; el disparador borra lo de más de 90 días y descarta lo que pasa de 20 por persona y
-- por día.
create table private.client_errors (
  id          bigint generated always as identity primary key,
  user_id     uuid default auth.uid(),
  message     text not null,
  stack       text not null,
  screen      text not null,
  app_version text not null,
  created_at  timestamptz not null default now()
);
create index client_errors_user_idx on private.client_errors (user_id, created_at);

create function private.limit_client_errors()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Sin identidad no hay a quién contarle el tope: no se guarda.
  if new.user_id is null then
    return null;
  end if;
  delete from private.client_errors where created_at < now() - interval '90 days';
  if (select count(*) from private.client_errors
       where user_id = new.user_id and created_at > now() - interval '1 day') >= 20 then
    return null;
  end if;
  return new;
end $$;
revoke all on function private.limit_client_errors() from public, anon, authenticated;
create trigger client_errors_limit before insert on private.client_errors
  for each row execute function private.limit_client_errors();

alter table private.client_errors enable row level security;
revoke all on private.client_errors from public, anon, authenticated;
grant insert (message, stack, screen, app_version) on private.client_errors to hogarly_api;
create policy client_errors_api_insert on private.client_errors for insert to hogarly_api
  with check (user_id = (select auth.uid()));
