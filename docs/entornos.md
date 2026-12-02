# Entornos

| Entorno | Para qué | Datos |
|---|---|---|
| Local (`npm run db:start`) | Desarrollo y pruebas | Se borran con `npm run db:reset` |
| Remoto de prueba (Supabase, `hogarly`, São Paulo) | Celulares reales | Migraciones de las fases 1 y 2 aplicadas el 2026-12-02; hogares de prueba |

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
| Compilar en la Mac | Sin cola ni cupo, con la firma guardada en Expo. Requiere Java 21 (`JAVA_HOME`) y `ANDROID_HOME=/opt/homebrew/share/android-commandlinetools`: `npx eas-cli build --local -p android -e preview --output <ruta>.apk`. La primera tardó unos 9 minutos. Solo hace falta al sumar una librería nativa, al cambiar la configuración de Android o para probar sin la Mac |

## Ingreso con Google

- En Google Cloud hacen falta dos clientes: **web** y **Android** (`com.hogarly.app` + huella SHA-1 de la firma). La huella de desarrollo y la de publicación son distintas ([guía](https://supabase.com/docs/guides/auth/social-login/auth-google?platform=react-native)).
- El identificador web va en Supabase y en `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.
- En el proyecto remoto hay que **apagar el registro por email** desde el panel: `config.jsonc` solo vale para el entorno local y `db push` no lo aplica.
- "Skip nonce check" queda apagado. Se prende solo si el ingreso falla por eso en el celular.

## Prueba de la fase 1

En curso desde el 2026-12-02, con un solo celular Android. Compilación de desarrollo, salvo donde se aclara.

| Caso | Resultado |
|---|---|
| Dos cuentas entran | Sí, en el mismo celular |
| Cada una crea su hogar | Sí |
| Ninguna ve el otro | La segunda cuenta vio "Crear hogar" y nada del primero. Falta en dos celulares a la vez |
| Cerrar y reabrir mantiene la sesión | Sí, también forzando el cierre |
| Cancelar el ingreso no rompe | Sí |
| En modo avión se ve "Reintentar" y no "Crear hogar" | Sí, con la compilación autónoma hecha en la Mac y el cierre forzado; "Reintentar" vuelve al hogar al recuperar la red |
| Doble toque en "Crear hogar" deja un solo hogar | Sí: el botón se apaga al primer toque |
| El teclado no tapa los campos ni "Crear hogar" con varios miembros | Sí, con 4 personas y una tercera cuenta, en la compilación de desarrollo |
| Abrir en modo avión después de más de una hora | Sí |
| Con el celular en modo oscuro se lee todo | Sí: la app queda clara, sin cambios. El modo oscuro no está hecho |

## Prueba de la fase 2

Con dos celulares Android y la compilación de desarrollo. Pendiente.

| Caso | Resultado |
|---|---|
| Invitar y entrar sin enlace | |
| Entrar reclamando un perfil sin conexión | |
| Cambiar el reparto | |
| Un medio con cierre, comparado con un resumen real del banco | |
| Dos cuentas en dos celulares a la vez (fase 1) | |
