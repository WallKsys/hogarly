-- La tarea que llama a `send-notifications` sola: sin ella el aviso de cierre de resumen no salía nunca.
begin;
select plan(5);

select results_eq(
  $$select schedule from cron.job where jobname = 'hogarly-notices'$$,
  array['5 * * * *'], 'corre cada hora (la función decide si es de día en cada hogar)');

select is(private.run_scheduled_notices(), null::bigint, 'sin la dirección y el secreto no llama a nada');

select vault.create_secret('http://127.0.0.1:1/functions/v1/send-notifications', 'notify_url');
select vault.create_secret('secreto-de-prueba', 'notify_secret');
select isnt(private.run_scheduled_notices(), null::bigint, 'con los dos, encola el llamado');
select results_eq(
  $$select url, headers->>'Authorization', convert_from(body, 'utf8')::jsonb->>'checkStatements'
      from net.http_request_queue order by id desc limit 1$$,
  $$values ('http://127.0.0.1:1/functions/v1/send-notifications', 'Bearer secreto-de-prueba', 'true')$$,
  'a la función, con el secreto y pidiendo revisar los resúmenes');

select ok(not has_function_privilege('authenticated', 'private.run_scheduled_notices()', 'execute'),
  'nadie de la app puede dispararla');

select * from finish();
rollback;
