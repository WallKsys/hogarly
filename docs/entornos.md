# Entornos

| Entorno | Para qué | Datos |
|---|---|---|
| Local (`npm run db:start`) | Desarrollo y pruebas | Se borran con `npm run db:reset` |
| Remoto de prueba (Supabase, `hogarly`, São Paulo) | Celulares reales | Migraciones aplicadas el 2026-12-02; sin datos |

## Qué ofrece el plan gratuito

Leído el 2026-12-02.

| Tema | Qué dice la fuente |
|---|---|
| Base | 500 MB por proyecto ([precios](https://supabase.com/pricing.md)) |
| Usuarios | 50.000 activos por mes, con ingreso social incluido ([precios](https://supabase.com/pricing.md)) |
| Proyectos | 2 activos ([precios](https://supabase.com/pricing.md)) |
| Pausa | Se pausa tras 1 semana sin actividad ([precios](https://supabase.com/pricing.md)) |
| Copias de seguridad | **No incluidas** ([precios](https://supabase.com/pricing.md)) |
| Tareas programadas (pg_cron) | La documentación no las limita a un plan, pero tampoco nombra el gratuito ([Cron](https://supabase.com/docs/guides/cron)). **Sin confirmar:** se prueba en el proyecto remoto |
| Ingreso con Google, costo | Supabase lo incluye. De Google no encontré ningún cargo, pero tampoco una página que diga que es gratis. **Sin confirmar** |
| Ingreso con Google, quién entra | Pidiendo solo identidad básica, en modo de prueba **entra cualquiera**, no solo los testers ([Google](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview)). No ve datos de otro hogar |
| Compilaciones de Expo | Cantidad limitada por mes en el plan gratuito; la página no da el número ([planes](https://docs.expo.dev/billing/plans/)) |

## Ingreso con Google

- En Google Cloud hacen falta dos clientes: **web** y **Android** (`com.hogarly.app` + huella SHA-1 de la firma). La huella de desarrollo y la de publicación son distintas ([guía](https://supabase.com/docs/guides/auth/social-login/auth-google?platform=react-native)).
- El identificador web va en Supabase y en `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.
- En el proyecto remoto hay que **apagar el registro por email** desde el panel: `config.jsonc` solo vale para el entorno local y `db push` no lo aplica.
- "Skip nonce check" queda apagado. Se prende solo si el ingreso falla por eso en el celular.

## Prueba de la fase 1

En curso desde el 2026-12-02, con un solo celular Android y la compilación de desarrollo.

| Caso | Resultado |
|---|---|
| Dos cuentas entran | Una entró con Google (confirmado en la base). Falta la segunda |
| Cada una crea su hogar | Una lo creó: 1 hogar, 1 administrador, 8 categorías, Efectivo y 1 período. Falta la segunda |
| Ninguna ve el otro | |
| Cerrar y reabrir mantiene la sesión | |
| Cancelar el ingreso no rompe | |
| En modo avión se ve "Reintentar" y no "Crear hogar" | |
| Doble toque en "Crear hogar" deja un solo hogar | |
| El teclado no tapa los campos ni "Crear hogar" con varios miembros | |
| Abrir en modo avión después de más de una hora | |
| Con el celular en modo oscuro se lee todo | |
