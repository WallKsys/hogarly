-- Si quien cobra es además el responsable de quien paga, confirma él: no hace falta un tercero, así que los demás
-- no tienen por qué ver ese pago en un hogar cerrado. Solo cambia la función; no toca datos.
create or replace function private.needs_third_party(p_from uuid, p_to uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select payer.speaks = receiver.speaks and receiver.speaks <> p_to
    from (select case when user_id is not null and status = 'active' then id else guardian_member_id end as speaks
            from public.household_members where id = p_from) payer,
         (select case when user_id is not null and status = 'active' then id else guardian_member_id end as speaks
            from public.household_members where id = p_to) receiver;
$$;
