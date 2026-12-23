-- Toda escritura pasa por `api` (opción D): la app (authenticated) solo lee, y hogarly_api tiene
-- exactamente los permisos de escritura de las tareas 2 a 7. Las listas salen de la base y se
-- comparan enteras: un permiso, una política o una función nueva hacen fallar esta prueba hasta que
-- se sume acá a propósito.
begin;
select plan(25);
select tests.seed_home();

-- ---------------------------------------------------------------------------
-- Permisos sobre tablas
-- ---------------------------------------------------------------------------
select is_empty($$
  select table_schema || '.' || table_name || ' ' || privilege_type from information_schema.role_table_grants
   where grantee = 'authenticated' and table_schema in ('public', 'private') and privilege_type <> 'SELECT'
  union all
  select table_schema || '.' || table_name || '.' || column_name || ' ' || privilege_type from information_schema.column_privileges
   where grantee = 'authenticated' and table_schema in ('public', 'private') and privilege_type <> 'SELECT'
$$, 'authenticated no tiene insert, update, delete ni nada más que select sobre ninguna tabla');

select set_eq($$
  select table_name::text from information_schema.role_table_grants
   where grantee = 'authenticated' and table_schema in ('public', 'private')
$$, array['households', 'household_members', 'household_invitations', 'billing_cycles', 'categories', 'payment_methods',
          'payment_cards', 'card_statements', 'purchases', 'transactions', 'transaction_shares', 'recurring_expenses',
          'recurring_shares', 'recurring_occurrences', 'settlement_payments', 'budget_configs', 'push_tokens', 'household_currencies'],
  'authenticated lee las tablas de public y ninguna de private');

select is_empty($$
  select table_schema || '.' || table_name from information_schema.role_table_grants
   where grantee in ('anon', 'PUBLIC') and table_schema in ('public', 'private')
  union all
  select table_schema || '.' || table_name from information_schema.column_privileges
   where grantee in ('anon', 'PUBLIC') and table_schema in ('public', 'private')
$$, 'anon y PUBLIC no tienen nada sobre las tablas');

-- Lo que creen las próximas migraciones (dueño postgres) en public: ni tablas, ni funciones, ni
-- secuencias (nextval o setval darían choques de claves) para anon o authenticated.
select is_empty($$
  select d.defaclobjtype::text || ' ' || pg_get_userbyid(a.grantee) || ' ' || a.privilege_type
    from pg_default_acl d, aclexplode(d.defaclacl) a
   where d.defaclrole = 'postgres'::regrole and d.defaclnamespace in (0, 'public'::regnamespace)
     and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
$$, 'los permisos por defecto de postgres en public no les dan nada a anon ni a authenticated');

select set_eq($$
  select table_name || ' ' || privilege_type from information_schema.role_table_grants
   where grantee = 'hogarly_api' and table_schema in ('public', 'private')
$$, array['households DELETE', 'card_statements DELETE', 'transaction_shares DELETE', 'recurring_shares DELETE', 'push_tokens DELETE'],
  'hogarly_api borra solo hogares (salida del último), resúmenes estimados y las partes de un gasto (al cambiar el reparto); el resto, por columna');

select set_eq($$
  select table_name || ' ' || privilege_type || ' ' || string_agg(column_name, ',' order by column_name)
    from information_schema.column_privileges
   where grantee = 'hogarly_api' and table_schema in ('public', 'private')
   group by table_name, privilege_type
$$, array[
  'billing_cycles INSERT ends_on,household_id,seq,starts_on',
  'billing_cycles UPDATE ends_on,starts_on',
  'budget_configs INSERT amount_minor,currency_code,household_id,thresholds',
  'budget_configs UPDATE amount_minor,currency_code,thresholds',
  'card_statements INSERT closes_on,cycle_id,due_on,household_id,payment_method_id',
  'card_statements UPDATE closes_on,due_on,status',
  'categories INSERT household_id,icon,name',
  'client_errors INSERT app_version,message,screen,stack',
  'categories UPDATE archived_at,icon,name',
  'household_invitations INSERT email,household_id,member_id,role',
  'household_invitations UPDATE accepted_at,revoked_at',
  'household_members INSERT display_name,guardian_member_id,household_id,kind,role,split_weight,user_id,visibility',
  'household_members UPDATE display_name,guardian_member_id,left_at,notifications_enabled,role,split_weight,status,user_id,visibility',
  'households INSERT currency_code,currency_exponent,default_visibility,id,name,period_rule,split_basis,time_zone',
  'households UPDATE card_counting,currency_code,currency_exponent,default_visibility,name,period_rule,settlement_enabled,split_basis,time_zone',
  'payment_cards INSERT assigned_member_id,holder_member_id,household_id,label,payment_method_id,split_mode',
  'payment_cards UPDATE archived_at,assigned_member_id,holder_member_id,label,split_mode',
  'payment_methods INSERT allows_installments,assigned_member_id,closing_rule,default_split_mode,due_rule,household_id,name,payer_member_id',
  'payment_methods UPDATE allows_installments,archived_at,assigned_member_id,closing_rule,default_split_mode,due_rule,name,payer_member_id',
  'purchases INSERT created_by_member_id,currency_code,first_installment,household_id,id,installment_count,payment_method_id,purchased_on,statement_shift',
  'purchases UPDATE currency_code,purchased_on,statement_shift',
  'push_tokens INSERT platform,token,updated_at',
  'push_tokens UPDATE platform,updated_at',
  'transaction_shares INSERT amount_minor,household_id,member_id,transaction_id',
  'recurring_expenses INSERT auto_confirm,card_id,category_id,concept,created_by_member_id,currency_code,date_rule,ends_on,estimated_minor,household_id,id,paid_by_member_id,payment_method_id,scope,split_basis,starts_on,visibility',
  'recurring_expenses UPDATE auto_confirm,card_id,category_id,concept,currency_code,date_rule,deleted_at,deleted_by_member_id,ends_on,estimated_minor,paid_by_member_id,payment_method_id,scope,split_basis,starts_on,visibility',
  'settlement_payments INSERT amount_minor,created_by_member_id,currency_code,from_member_id,household_id,id,note,paid_on,resolved_at,resolved_by_member_id,resolved_by_payer,resolved_on_behalf,status,to_member_id',
  'settlement_payments UPDATE amount_minor,note,paid_on,rejection_note,resolved_at,resolved_by_member_id,resolved_by_payer,resolved_on_behalf,status',
  'recurring_shares INSERT household_id,member_id,recurring_id,weight',
  'recurring_occurrences INSERT currency_code,cycle_id,estimated_minor,expected_on,household_id,id,recurring_id',
  'recurring_occurrences UPDATE currency_code,estimated_minor,expected_on,status,transaction_id',
  'transactions INSERT amount_minor,card_id,category_id,concept,created_by_member_id,currency_code,cycle_id,household_id,installment_count,installment_number,is_refund,paid_by_member_id,payment_method_id,purchase_id,purchased_on,refund_of_purchase_id,scope,statement_id,visibility',
  'transactions UPDATE amount_minor,category_id,concept,cycle_id,deleted_at,deleted_by_member_id,purchased_on,scope,statement_id,updated_at,updated_by_member_id,visibility'],
  'hogarly_api escribe exactamente estas columnas (lista cerrada de las tareas 2 a 7 y de las compras)');

-- ---------------------------------------------------------------------------
-- Políticas
-- ---------------------------------------------------------------------------
select is_empty($$
  select schemaname || '.' || tablename || '.' || policyname from pg_policies
   where schemaname in ('public', 'private', 'realtime') and cmd <> 'SELECT' and roles <> '{hogarly_api}'
$$, 'toda política de escritura es solo de hogarly_api');

select set_eq($$
  select tablename || '.' || policyname || ' ' || cmd || ' ' || array_to_string(roles, ',') from pg_policies
   where schemaname in ('public', 'private', 'realtime')
$$, array[
  'billing_cycles.cycles_read SELECT authenticated',
  'billing_cycles.cycles_api_insert INSERT hogarly_api',
  'billing_cycles.cycles_api_update UPDATE hogarly_api',
  'budget_configs.budget_read SELECT authenticated',
  'budget_configs.budget_api_insert INSERT hogarly_api',
  'budget_configs.budget_api_update UPDATE hogarly_api',
  'card_statements.statements_read SELECT authenticated',
  'card_statements.statements_api_insert INSERT hogarly_api',
  'card_statements.statements_api_update UPDATE hogarly_api',
  'card_statements.statements_api_delete DELETE hogarly_api',
  'categories.categories_read SELECT authenticated',
  'client_errors.client_errors_api_insert INSERT hogarly_api',
  'categories.categories_api_insert INSERT hogarly_api',
  'categories.categories_api_update UPDATE hogarly_api',
  'household_invitations.invitations_admin_read SELECT authenticated',
  'household_invitations.invitations_api_read SELECT hogarly_api',
  'household_invitations.invitations_api_read_mine SELECT hogarly_api',
  'household_invitations.invitations_api_create INSERT hogarly_api',
  'household_invitations.invitations_api_accept UPDATE hogarly_api',
  'household_invitations.invitations_api_revoke UPDATE hogarly_api',
  'household_members.members_read SELECT authenticated',
  'household_members.members_api_read_claimable SELECT hogarly_api',
  'household_members.members_api_create_founder INSERT hogarly_api',
  'household_members.members_api_insert_fund INSERT hogarly_api',
  'household_members.members_api_insert_unconnected INSERT hogarly_api',
  'household_members.members_api_join INSERT hogarly_api',
  'household_members.members_api_claim UPDATE hogarly_api',
  'household_members.members_api_update UPDATE hogarly_api',
  'household_members.members_api_update_own_profile UPDATE hogarly_api',
  'households.households_read SELECT authenticated',
  'households.households_api_read_invited SELECT hogarly_api',
  'households.households_api_create INSERT hogarly_api',
  'households.households_api_update UPDATE hogarly_api',
  'households.households_api_lock_invited UPDATE hogarly_api',
  'households.households_api_delete DELETE hogarly_api',
  'payment_cards.cards_read SELECT authenticated',
  'payment_cards.cards_api_insert INSERT hogarly_api',
  'payment_cards.cards_api_update UPDATE hogarly_api',
  'payment_methods.methods_read SELECT authenticated',
  'payment_methods.methods_api_insert INSERT hogarly_api',
  'payment_methods.methods_api_update UPDATE hogarly_api',
  'push_tokens.push_tokens_read SELECT authenticated',
  'push_tokens.push_tokens_api_insert INSERT hogarly_api',
  'push_tokens.push_tokens_api_update UPDATE hogarly_api',
  'push_tokens.push_tokens_api_delete DELETE hogarly_api',
  'purchases.purchases_read SELECT authenticated',
  'purchases.purchases_api_insert INSERT hogarly_api',
  'purchases.purchases_api_update UPDATE hogarly_api',
  'transactions.transactions_read SELECT authenticated',
  'transactions.transactions_api_insert INSERT hogarly_api',
  'transactions.transactions_api_update UPDATE hogarly_api',
  'transaction_shares.shares_read SELECT authenticated',
  'transaction_shares.shares_api_insert INSERT hogarly_api',
  'transaction_shares.shares_api_delete DELETE hogarly_api',
  'recurring_expenses.recurring_api_insert INSERT hogarly_api',
  'recurring_expenses.recurring_api_update UPDATE hogarly_api',
  'recurring_shares.recurring_shares_api_insert INSERT hogarly_api',
  'recurring_shares.recurring_shares_api_delete DELETE hogarly_api',
  'recurring_occurrences.occurrences_api_insert INSERT hogarly_api',
  'recurring_occurrences.occurrences_api_update UPDATE hogarly_api',
  'recurring_expenses.recurring_read SELECT authenticated',
  'recurring_shares.recurring_shares_read SELECT authenticated',
  'recurring_occurrences.occurrences_read SELECT authenticated',
  'settlement_payments.payments_api_insert INSERT hogarly_api',
  'settlement_payments.payments_api_update UPDATE hogarly_api',
  'settlement_payments.payments_read SELECT authenticated',
  'messages.household_listens SELECT authenticated'],
  'las políticas son exactamente estas');

-- ---------------------------------------------------------------------------
-- Funciones: quién ejecuta cada una (app = authenticated, api = hogarly_api, que también hereda las
-- de la app). Las de acceso las usan las políticas de lectura; los disparadores no los ejecuta nadie.
-- ---------------------------------------------------------------------------
select set_eq($$
  select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') '
         || coalesce(nullif(concat_ws(',',
              case when has_function_privilege('anon', p.oid, 'execute') then 'anon' end,
              case when has_function_privilege('authenticated', p.oid, 'execute') then 'app' end,
              case when has_function_privilege('hogarly_api', p.oid, 'execute') then 'api' end), ''), 'nadie')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private')
$$, array[
  'public.balance_breakdown(p_member uuid, p_other uuid) app,api',
  'public.household_is_open() app,api',
  'public.household_transfers() app,api',
  'public.my_balances(p_member uuid) app,api',
  'public.member_exit_status(p_member uuid) app,api',
  'private.needs_third_party(p_from uuid, p_to uuid) app,api',
  'private.no_future_payment() nadie',
  'private.default_currency() nadie',
  'private.default_occurrence_currency() nadie',
  'private.default_transaction_currency() nadie',
  'private.has_live_refunds(p_purchase uuid) api',
  'public.preview_invitation() app,api',
  -- Ayudantes de RLS
  'private.my_member_id() app,api',
  'private.my_household_id() app,api',
  'private.is_admin() app,api',
  'private.my_represented_ids() app,api',
  'private.my_payable_ids() app,api',
  'private.has_share(p_transaction uuid) app,api',
  'private.can_see_transaction(p_transaction uuid) app,api',
  'private.can_see_purchase(p_purchase uuid) app,api',
  'private.can_see_recurring(p_recurring uuid) app,api',
  'private.household_is_open() app,api',
  -- Solo la función: identidad, casos sin hogar y lo que lee sin ver
  'private.my_email() api',
  'private.my_open_invitations() api',
  'private.email_in_my_household(p_email text) api',
  'private.household_has_members(p_household uuid) api',
  'private.is_date_rule(r jsonb, allow_manual boolean) api',
  'private.statement_has_transactions(p_statement uuid) api',
  'private.purchases_between_closings(p_method uuid, p_after date, p_until date) api',
  'private.member_exit_debts(p_member uuid) api',
  -- Las usan otras funciones o la carga de datos, nunca la app
  'private.google_email(p_user uuid) nadie',
  'private.household_today(p_household uuid) nadie',
  -- Disparadores
  'private.check_household_split() nadie',
  'private.check_shares() nadie',
  'private.check_household_admin() nadie',
  'private.bump_split_version() nadie',
  'private.bump_split_version_on_basis() nadie',
  'private.bump_version() nadie',
  'private.bump_purchase_version() nadie',
  'private.bump_recurring_version() nadie',
  'private.no_future_date() nadie',
  'private.guard_member_privacy() nadie',
  'private.guard_member_user() nadie',
  'private.limit_client_errors() nadie',
  'private.move_purchases_on_closing() nadie',
  'private.handle_member_exit_installments() nadie',
  'private.enqueue_budget_notifications() nadie',
  'private.enqueue_payment_notifications() nadie',
  'private.run_scheduled_notices() nadie',
  'private.notify_change() nadie'],
  'las funciones y quién las ejecuta son exactamente estas');

-- Toda función que ejecuta la app o `api` corre con los permisos de su dueño y con el camino de
-- búsqueda vacío (nadie la desvía con un esquema propio); la única excepción es la que solo mira un JSON.
select is_empty($$
  select p.oid::regprocedure::text from pg_proc p
   where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
     and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('hogarly_api', p.oid, 'execute'))
     and p.proname <> 'is_date_rule'
     and not (p.prosecdef and 'search_path=""' = any (coalesce(p.proconfig, '{}')))
$$, 'las funciones ejecutables son SECURITY DEFINER con search_path vacío');

select is_empty($$
  select p.oid::regprocedure::text from pg_proc p
   where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
     and p.provolatile = 'v' and p.prorettype <> 'trigger'::regtype
     -- La única excepción: la tarea programada, que solo encola un llamado HTTP y nadie de la app ejecuta.
     and p.oid <> 'private.run_scheduled_notices()'::regprocedure
$$, 'ninguna función de escritura queda en SQL: solo escriben los disparadores');

-- ---------------------------------------------------------------------------
-- Lo que esta tarea pasó a `api`: la app ya no escribe directo, ni siendo administradora.
-- ---------------------------------------------------------------------------
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$insert into public.categories (household_id, name) values ('10000000-0000-0000-0000-000000000000', 'Viajes')$$,
  '42501', null, 'la app no crea categorías');
select throws_ok($$update public.categories set archived_at = now()$$, '42501', null, 'ni las archiva');
select throws_ok($$insert into public.budget_configs (household_id, amount_minor) values ('10000000-0000-0000-0000-000000000000', 1000)$$,
  '42501', null, 'ni pone el tope');
select throws_ok($$insert into public.push_tokens (token, user_id, platform) values ('t', '00000000-0000-0000-0000-0000000000a1', 'android')$$,
  '42501', null, 'ni guarda su token de avisos');

-- La función sí, con el límite del hogar y, en categorías y tope, solo quien administra.
select tests.as_api('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$insert into public.categories (household_id, name, icon) values ('10000000-0000-0000-0000-000000000000', 'Viajes', 'avion')$$,
  'api crea categorías');
select lives_ok($$update public.categories set name = 'Paseos', icon = null, archived_at = now() where name = 'Viajes'$$, 'y las cambia');
select lives_ok($$insert into public.budget_configs (household_id, amount_minor) values ('10000000-0000-0000-0000-000000000000', 1000)
                  on conflict (household_id) do update set amount_minor = excluded.amount_minor, thresholds = excluded.thresholds$$,
  'y pone el tope');
select throws_ok($$insert into public.budget_configs (household_id, amount_minor) values ('20000000-0000-0000-0000-000000000000', 1000)$$,
  '42501', null, 'no el de otro hogar');
select lives_ok($$insert into public.push_tokens (token, platform) values ('de-ana', 'android')$$, 'guarda un token, que la base pone a su nombre');
select throws_ok($$insert into public.push_tokens (token, user_id, platform) values ('de-beto', '00000000-0000-0000-0000-0000000000b1', 'android')$$,
  '42501', null, 'nunca a nombre de otro');

select tests.as_api('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$insert into public.budget_configs (household_id, amount_minor) values ('10000000-0000-0000-0000-000000000000', 1)
                   on conflict (household_id) do update set amount_minor = excluded.amount_minor$$,
  '42501', null, 'un miembro común no cambia el tope aunque la operación se equivoque');
select is((select count(*) from public.push_tokens), 0::bigint, 'Beto no ve el token de Ana');

select tests.as_owner();
select is((select user_id from public.push_tokens where token = 'de-ana'), '00000000-0000-0000-0000-0000000000a1'::uuid, 'el token quedó de Ana');
select is((select amount_minor from public.budget_configs), 1000::bigint, 'y el tope de su hogar');

select * from finish();
rollback;
