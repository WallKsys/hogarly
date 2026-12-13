-- Llama a `send-notifications` cada hora: es la única forma de que el aviso de cierre de resumen salga
-- sin que nadie abra la app, y de paso reintenta lo que haya quedado sin enviar. La función decide si
-- en la zona de cada hogar es de día.
--
-- La dirección y el secreto son de cada entorno y no van en el repositorio: viven en Vault
-- (`notify_url`, `notify_secret`; los pone `scripts/notify-secret.sh`). Sin ellos la tarea no hace nada.
create extension if not exists pg_net;
create extension if not exists pg_cron;

create function private.run_scheduled_notices()
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_url    text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'notify_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'notify_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := v_url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := jsonb_build_object('checkStatements', true),
    -- Con la función en frío y varios avisos, los 5 s por defecto no alcanzan.
    timeout_milliseconds := 30000
  );
end $$;
revoke all on function private.run_scheduled_notices() from public, anon, authenticated;

select cron.schedule('hogarly-notices', '5 * * * *', 'select private.run_scheduled_notices()');
