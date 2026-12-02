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

Pendiente. Con dos celulares Android (A administra, B se suma), la compilación de desarrollo, la Mac con Metro y los tres en el mismo wifi. Antes: cerrar y abrir la app en A.

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 0 | A en Cueva3 y B en otro hogar (otra cuenta), a la vez | Ninguno ve nada del otro (cierra el pendiente de la fase 1) | |
| 1 | B sale de su hogar, siendo su único registrado: Configuración → Salir del hogar | Pide escribir el nombre. Con el nombre mal no deja; bien escrito lo borra y B ve la creación del hogar | |
| 2 | A, en Miembros: "Agregar a alguien sin la app", con el nombre de B | Aparece en la lista: "Sin la app · responde…" | |
| 3 | A, en Invitaciones: email de Google de B y, en "¿Es alguien que ya está en la lista?", su perfil | Queda "Pendiente" | |
| 4 | B toca "Buscar una invitación" | Ve "Te invitaron", con quién invita y a qué hogar | |
| 5 | B toca "Entrar" | Entra al hogar con el perfil del paso 2, sin uno duplicado | |
| 6 | A vuelve a la app y mira Miembros e Invitaciones | B figura como "Miembro" y la invitación ya no está pendiente | |
| 7 | A, en Reparto: porcentajes que sumen 100 entre todos (60/40 si son dos), guardar y volver a abrir | Quedan guardados | Al crear un hogar con varias personas no dejó seguir con más ni con menos de 100 (mismo control). Falta guardarlo desde Reparto |
| 8 | B mira Configuración | No ve Reparto, Invitaciones ni Período | |
| 9 | B cambia su nombre en Mi perfil; A sale de la app y vuelve a Miembros | A ve el nombre nuevo | |
| 10 | A, en Medios de pago: una tarjeta con cierre y vencimiento según un resumen real del banco, y la abre | Propone tres resúmenes. Anotar si coinciden con los del banco | |
| 11 | A corrige la fecha de uno y confirma otro | Quedan como "Confirmado" | |
| 12 | A agrega una tarjeta adicional para B, la abre, cambia el nombre y la guarda | Se ve el cambio | |
| 13 | B, con la app cerrada del todo, la vuelve a abrir | Sigue en el hogar, sin volver a ingresar | |

Con la **misma cuenta** en los dos celulares (después de lo anterior):

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 14 | Entrar con la cuenta de A también en el otro celular | Los dos quedan adentro, en el mismo hogar | |
| 15 | En uno, cambiar el nombre en Mi perfil; en el otro, salir de la app y volver a Miembros | Se ve el nombre nuevo | |
| 16 | Cerrar la sesión en uno solo | Ese vuelve al ingreso; el otro sigue adentro, también al cerrarlo y abrirlo | |
