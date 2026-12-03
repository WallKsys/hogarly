-- Crear un hogar pasó a `api` (createHousehold): sus casos están en
-- supabase/functions/api/ops/household.test.ts. Acá quedan los permisos de todas las funciones.
begin;
select plan(3);

-- Permisos de todas las funciones, presentes y futuras
select is_empty($$
  select p.oid::regprocedure::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and has_function_privilege('anon', p.oid, 'execute')
$$, 'anon no ejecuta ninguna función de public');
select set_eq($$
  select p.proname::text from pg_proc p
   where p.pronamespace = 'private'::regnamespace
     and has_function_privilege('authenticated', p.oid, 'execute')
$$, array['my_member_id', 'my_household_id', 'is_admin', 'my_represented_ids', 'my_payable_ids', 'has_share',
          'can_see_transaction', 'can_see_purchase', 'can_see_recurring', 'household_is_open'],
  'de private, la app ejecuta solo las funciones de acceso');

select set_eq($$
  select p.proname::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and has_function_privilege('authenticated', p.oid, 'execute')
$$, array['my_balances', 'add_unconnected_member', 'update_member',
          'set_household_split', 'deactivate_member', 'enable_fund', 'create_invitation', 'revoke_invitation',
          'preview_invitation', 'accept_invitation', 'leave_household',
          'save_payment_method', 'save_card', 'archive_payment_method',
          'confirm_statement', 'set_statement_dates', 'prepare_statements', 'archive_card'],
  'de public, la app ejecuta solo estas funciones');

select * from finish();
rollback;
