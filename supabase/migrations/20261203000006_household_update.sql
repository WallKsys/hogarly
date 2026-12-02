-- El control de period_rule usa esta función: sin permiso, un administrador no puede cambiar
-- ni siquiera el nombre del hogar. Es inmutable y no lee datos.
grant execute on function private.is_date_rule(jsonb, boolean) to authenticated;
