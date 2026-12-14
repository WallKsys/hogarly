# Diagnóstico y arreglos chicos

**Aprobado el 2026-12-14.** Sale de una revisión externa del proyecto. Una sola entrega, sin APK nuevo.

## Para qué
Hoy, si la app se rompe en un celular o un aviso no sale, nadie se entera. Se suma un registro de errores propio y se arreglan tres cosas chicas.

## Qué entra
1. **Avisos:** `api` espera (`EdgeRuntime.waitUntil`) el pedido a `send-notifications` aunque ya haya respondido, y deja registro si falla o si la respuesta no es correcta.
2. **Pantallas:** gasto, fijo, confirmar fijo, saldos con alguien, carga, buscar y no enviados solo existen con sesión y hogar.
3. **Lista de gastos:** cada gasto llega con su compra en la misma consulta. El tope de 1.000 filas por período queda como está.
4. **Registro de errores:**
   - Se mandan los errores que rompen una pantalla y los de JavaScript que nadie atrapa: mensaje (500), detalle técnico (4000), pantalla (el patrón de la ruta, sin ids) y versión. No se adjuntan datos de gastos.
   - Se guardan en `private.client_errors`: 90 días, hasta 20 por persona y por día. Se leen desde el panel de Supabase.
   - En el servidor, una línea por llamada: operación, milisegundos y resultado.

## Límites aceptados
- No avisa a nadie: hay que ir a mirar la tabla.
- Se pierde lo que falle sin señal o sin sesión, los cierres nativos y las promesas rechazadas sin atrapar. Un error fatal puede cerrar la app antes de que salga el envío.
- El detalle técnico llega minificado: sirven sobre todo el mensaje, la pantalla y la versión.

## Fuera
Sentry u otro servicio, cifrar la sesión, límite de pedidos a `api`, paginar en el servidor, virtualizar listas.

## Caminos considerados
- **Tabla propia (elegido):** sale con `eas update` y los datos no salen de Supabase; ve menos.
- **Sentry:** capta cierres nativos y avisa solo; exige APK nuevo y manda datos a un tercero.

## Publicación
Primero la migración y `api`, después `eas update`.
