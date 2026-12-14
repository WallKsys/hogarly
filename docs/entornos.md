# Entornos

| Entorno | Para qué | Datos |
|---|---|---|
| Local (`npm run db:start`) | Desarrollo y pruebas | Se borran con `npm run db:reset` |
| Remoto de prueba (Supabase, `hogarly`, São Paulo) | Celulares reales | Migraciones de las fases 1 y 2 aplicadas el 2026-12-02 y las de la fase 3a y de sacar en un paso (000019) el 2026-12-04, con la función `api`; hogares de prueba. La 000020 (compras, fase 3b entrega 1) **todavía no está aplicada**: el proyecto se pausó el 2026-12-08 y se reactiva para la prueba en el celular |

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
| Compilar en la Mac | Sin cola ni cupo, con la firma guardada en Expo. Requiere Java 21 (`JAVA_HOME`) y `ANDROID_HOME=/opt/homebrew/share/android-commandlinetools`: `GOOGLE_SERVICES_JSON="$PWD/google-services.json" npx eas-cli build --local -p android -e preview --output <ruta>.apk`. Sin esa variable la compilación no ve el archivo de Firebase (está fuera de git) y se corta porque la huella no coincide. La primera tardó unos 9 minutos. Solo hace falta al sumar una librería nativa, al cambiar la configuración de Android o para probar sin la Mac |

## Copia de seguridad

El plan gratuito no guarda copias. Se sacan a mano desde la Mac, con Docker abierto y la CLI enlazada al proyecto:

```sh
scripts/backup.sh                                      # deja la copia en ~/Backups/hogarly/<fecha>
scripts/restore-check.sh ~/Backups/hogarly/<fecha>     # comprueba que se puede recuperar
```

La copia lleva las cuentas y todos los datos (`data.sql`), más el esquema y los roles de referencia y el commit con el que se sacó. Son datos personales: no va al repo, y conviene guardar una segunda fuera de la Mac (un disco o una carpeta privada). Con el proyecto pausado no se puede sacar: primero "Restore project" en el panel.

`restore-check.sh` levanta una base descartable con las migraciones del repo, carga `data.sql` y compara las filas. No toca el remoto ni la base local de siempre. Correrlo después de sumar migraciones y antes de confiar en una copia vieja.

### Recuperar en un proyecto nuevo

No se probó contra un proyecto real: lo probado es la carga en una base local igual.

1. Crear el proyecto en Supabase y enlazarlo: `npx supabase link --project-ref <ref>`.
2. Pararse en el commit de `commit.txt` y subir las migraciones: `npx supabase db push --remote --yes`.
3. Cargar los datos, con la cadena de conexión del panel (Connect → Session pooler):
   `docker run --rm -i public.ecr.aws/supabase/postgres:17.12.0.002 psql "<cadena>" --single-transaction -v ON_ERROR_STOP=1 < data.sql`
4. Lo que no viaja en la copia: la contraseña de la API (`scripts/api-password.sh`), el secreto de los avisos (`scripts/notify-secret.sh`), las funciones (`npx supabase functions deploy --remote --yes`), el ingreso con Google y el acceso público de Realtime (apagado).
5. Cambiar la dirección y la clave del proyecto en las variables `EXPO_PUBLIC_*` del entorno `preview` de Expo y publicar una actualización.

## Actualizaciones a distancia

El APK de prueba (perfil `preview`) busca cambios al abrirse y los usa la vez siguiente: abrir, cerrar del todo y volver a abrir. Antes de publicar: `npm run check`, y si el cambio necesita migración o `api`, se suben antes. Se arma el paquete sin el `.env` local, se comprueba que apunta al remoto y se publica ese mismo paquete:

```sh
npx eas-cli env:exec preview "EXPO_NO_DOTENV=1 npx expo export --platform android --clear" --non-interactive
grep -a -c "wechlfwjhhoxogzbboit.supabase.co" dist/_expo/static/js/android/*.hbc   # tiene que dar 1
npx eas-cli update --channel preview --environment preview --platform android --skip-bundler --input-dir dist -m "qué cambia"
```

En **Configuración**, abajo, cada celular dice qué versión corre y de cuándo es.

Hace falta un APK nuevo solo si cambia algo nativo (una librería nativa, permisos, ícono, versión de Expo): la versión de compatibilidad (`fingerprint`) cambia sola y el APK viejo no recibe lo que no puede correr.

## Errores de la app

La app manda a `api` lo que rompe una pantalla y los errores de JavaScript que nadie atrapa. No avisa a nadie: se miran en el panel de Supabase → SQL Editor. Se borran a los 90 días y entran hasta 20 por persona y por día.

```sql
select created_at, screen, app_version, message, stack from private.client_errors order by created_at desc limit 50;
```

No se captan los cierres nativos, las promesas rechazadas sin atrapar ni lo que falle sin señal o sin sesión. En el registro de la función (`npx supabase logs --remote --service functions`) queda además una línea por llamada: operación, milisegundos y resultado.

## Ingreso con Google

- En Google Cloud hacen falta dos clientes: **web** y **Android** (`com.hogarly.app` + huella SHA-1 de la firma). La huella de desarrollo y la de publicación son distintas ([guía](https://supabase.com/docs/guides/auth/social-login/auth-google?platform=react-native)).
- El identificador web va en Supabase y en `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.
- En el proyecto remoto hay que **apagar el registro por email** desde el panel: `config.jsonc` solo vale para el entorno local y `db push` no lo aplica.
- "Skip nonce check" queda apagado. Se prende solo si el ingreso falla por eso en el celular.
- **Sin nonce:** la versión gratuita de `@react-native-google-signin/google-signin` no deja mandar uno (es de la versión paga). Sin él, quien robara un token de Google de esta app podría reusarlo para entrar hasta que vence (una hora como máximo). Para robarlo tendría que leerlo del celular o de la conexión, que va cifrada. **Riesgo aceptado** el 2026-12-03.
- Los respaldos de Android están apagados (`allowBackup: false`): la sesión no viaja a la nube ni se restaura en otro celular.

## Prueba de la fase 1

En curso desde el 2026-12-02, con un solo celular Android. Compilación de desarrollo, salvo donde se aclara.

| Caso | Resultado |
|---|---|
| Dos cuentas entran | Sí, en el mismo celular |
| Cada una crea su hogar | Sí |
| Ninguna ve el otro | Sí, también con dos cuentas en dos celulares a la vez |
| Cerrar y reabrir mantiene la sesión | Sí, también forzando el cierre |
| Cancelar el ingreso no rompe | Sí |
| En modo avión se ve "Reintentar" y no "Crear hogar" | Sí, con la compilación autónoma hecha en la Mac y el cierre forzado; "Reintentar" vuelve al hogar al recuperar la red |
| Doble toque en "Crear hogar" deja un solo hogar | Sí: el botón se apaga al primer toque |
| El teclado no tapa los campos ni "Crear hogar" con varios miembros | Sí, con 4 personas y una tercera cuenta, en la compilación de desarrollo |
| Abrir en modo avión después de más de una hora | Sí |
| Con el celular en modo oscuro se lee todo | Sí: la app queda clara, sin cambios. El modo oscuro no está hecho |

## Prueba de la fase 2

Hecha el 2026-12-02 con dos cuentas propias en dos celulares Android (A administra, B se suma). Con la compilación de desarrollo, la Mac con Metro y los tres en el mismo wifi. Antes: cerrar y abrir la app en A.

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 0 | A en Cueva3 y B en otro hogar (otra cuenta), a la vez | Ninguno ve nada del otro (cierra el pendiente de la fase 1) | Sí: cada cuenta ve solo su hogar |
| 1 | B sale de su hogar, siendo su único registrado: Configuración → Salir del hogar | Pide escribir el nombre. Con el nombre mal no deja; bien escrito lo borra y B ve la creación del hogar | Sí: el botón se habilita recién con el nombre bien escrito |
| 2 | A, en Miembros: "Agregar a alguien sin la app", con el nombre de B | Aparece en la lista: "Sin la app · responde…" | Sí |
| 3 | A, en Invitaciones: email de Google de B y, en "¿Es alguien que ya está en la lista?", su perfil | Queda "Pendiente" | Sí |
| 4 | B toca "Buscar una invitación" | Ve "Te invitaron", con quién invita y a qué hogar | Sí |
| 5 | B toca "Entrar" | Entra al hogar con el perfil del paso 2, sin uno duplicado | Sí |
| 6 | A vuelve a la app y mira Miembros e Invitaciones | B figura como "Miembro" y la invitación ya no está pendiente | Sí. Observación: la invitación aceptada desaparece; convendría ver un historial con su estado |
| 7 | A, en Reparto: porcentajes que sumen 100 entre todos (60/40 si son dos), guardar y volver a abrir | Quedan guardados | Sí (el control del 100 % también al crear un hogar) |
| 8 | B mira Configuración | No ve Reparto, Invitaciones ni Período | Sí |
| 9 | Con A en el inicio: B cambia su nombre en Mi perfil; A entra a Configuración y vuelve al inicio | A ve el nombre nuevo, sin cerrar sesión | Sí, después de corregirlo: el inicio no se releía al volver |
| 10 | A, en Medios de pago → Visa mica → Datos: Tarjeta de crédito, quién paga, cierre y vencimiento según un resumen real del banco | Al guardar vuelve al medio y propone tres resúmenes. Anotar si coinciden con los del banco | Sí, después de rediseñar la pantalla y repetido con medios nuevos |
| 11 | A abre un resumen y corrige la fecha; abre otro y lo confirma | Los dos quedan como "Confirmado" | Sí, en la primera vuelta (Visa mica: tres confirmados en la base). En la segunda se informó bien, pero Visa Wallito no tiene ninguno confirmado |
| 12 | A, en Visa mica: "Agregar una adicional" para B, con nombre; abrirla, cambiarle el nombre y guardar | Se ve el cambio, y la pantalla se entiende | Sí, repetido con medios nuevos |
| 13 | B, con la app cerrada del todo, la vuelve a abrir | Sigue en el hogar, sin volver a ingresar | Sí |

Con la **misma cuenta** en los dos celulares (después de lo anterior):

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 14 | Entrar con la cuenta de A también en el otro celular | Los dos quedan adentro, en el mismo hogar | Sí |
| 15 | En uno, cambiar el nombre en Mi perfil; en el otro, salir de la app y volver a Miembros | Se ve el nombre nuevo | Sí |
| 16 | Cerrar la sesión en uno solo | Ese vuelve al ingreso; el otro sigue adentro, también al cerrarlo y abrirlo | Sí |
| 17 | A mira Invitaciones | La aceptada está en Historial, con su fecha | Sí |
| 18 | B, en Medios de pago | Solo se abren los que paga B. Dice "Podés cambiar los que pagás vos." | Sí. Después se agregó que cada uno vea en la lista la tarjeta que usa; eso no se probó en el celular |
| 19 | B: "Agregar medio" | No ofrece Efectivo y solo B puede pagar. Al guardar, abre el medio | Sí |
| 20 | B edita ese medio y le agrega una adicional para A; A lo mira | A ve los cambios | Sí, después de corregir que las listas se releyeran al volver atrás |

Arreglos de la revisión (PR 3), el 2026-12-03, en el celular de A salvo el 24:

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 21 | Mirar el inicio | Aparece el período en curso, con sus fechas | Sí |
| 22 | En un resumen estimado, cambiar la fecha de cierre | Queda solo "Guardar fechas"; al guardar, "Confirmado" con la fecha escrita | Sí |
| 23 | En otro, cambiar la fecha y volver a escribir la original | Vuelve "Las fechas están bien" | Sí |
| 24 | B renombra Master Mica como "Visa Wallito" | No lo guarda: el nombre ya existe | Sí |

## Fase 3a: cómo poner la API en el remoto

En orden, en una terminal (con `!` desde Claude Code los scripts no pueden esperar ni pedir nada: lo avisan y no hacen nada).

La CLI apunta al entorno local salvo que se le diga `--remote`, y para cambiar el remoto pide además `--yes`.

1. Migraciones: `npx supabase db push --remote --dry-run`, y con el visto bueno, `npx supabase db push --remote --yes`.
2. Contraseña de la API: `scripts/api-password.sh --dry-run` (muestra los pasos, no genera nada) y después `scripts/api-password.sh`. No usa la contraseña de `postgres` ni se conecta a la base:
   1. Genera una contraseña nueva para `hogarly_api` y copia al portapapeles un SQL con su verificador (un hash, no la contraseña).
   2. Pegarlo en el panel → SQL Editor y correrlo. Si el rol no existe o tiene más permisos de los que debe, el SQL da error y no cambia nada (cortar el script con Ctrl+C).
   3. Con "Success. No rows returned", volver a la terminal y apretar Enter: guarda el secreto `API_DB_URL` (pooler de transacciones, con `sslmode=require`). La función no se queda en eso: verifica el certificado del pooler (y su nombre) contra la raíz de Supabase, que lleva adentro (`supabase/functions/api/supabaseCa.ts`, la `prod-ca-2021.crt` del panel → Database → SSL; vence en 2031). Si el certificado no es de Supabase, no se conecta.

   La contraseña no se muestra ni queda en ningún archivo: si hace falta otra, se vuelve a correr.
3. Función: `npx supabase functions deploy api --remote --yes`. Su registro: `npx supabase logs --remote --service functions`.
4. Prueba: `npm run api:smoke:remote`. Es la que comprueba que la función entra a la base con la contraseña nueva. Pide la clave anon (o publishable) y la service_role (o secret) del panel (Settings → API Keys) sin mostrarlas: pegarlas ahí y no como `SMOKE_SERVICE_KEY=… npm run …`, que queda en el historial de la terminal. Crea una cuenta `smoke-…@example.test`, prueba la función con una sesión ES256 de verdad y al final sale del hogar por la función (`leaveHousehold`, que lo borra) y borra la cuenta. Si no puede, dice qué borrar a mano. La primera llamada después de cambiar la contraseña puede fallar una vez (500, `password authentication failed for user "hogarly_api"` en el log de la función): el pooler todavía tiene la anterior y la renueva solo. Si la única falla es esa, se vuelve a correr.
5. Panel: Realtime → apagar el acceso a canales públicos. Security Advisor: anotar acá lo que marque.

Hecho el 2026-12-04: la prueba remota pasó entera, con una sesión ES256 de verdad y sin dejar nada.

Security Advisor, el 2026-12-04:

| Aviso | Qué es |
|---|---|
| `my_balances` es SECURITY DEFINER y la puede llamar `authenticated` | A propósito: es una de las dos lecturas que usa la app. Solo responde por los medios que paga quien llama, y el hogar sale de su sesión |
| `preview_invitation`, lo mismo | A propósito: la otra lectura. Solo muestra invitaciones al email de quien llama |
| Protección de contraseñas filtradas apagada | No aplica: se entra solo con Google |

El acceso público a Realtime quedó apagado; el servicio sigue prendido.

## Prueba de la fase 3a

Hecha el 2026-12-04 con el APK autónomo de la rama `fase-3` en los dos celulares (A administra, B se suma), contra el remoto. Toda escritura pasa por la función `api`.

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 2–24 | Las de la fase 2 | Lo mismo que entonces | Sí. En la 4, B no tuvo que tocar "Buscar una invitación": al abrir la app sin hogar ya ve "Te invitaron" con "Entrar". Es lo esperado: la app busca al abrirse, y el botón sirve para una invitación que llega con la app abierta |
| 25 | A y B en Miembros. Uno cambia su nombre en Mi perfil | El otro lo ve sin salir de la pantalla | Sí |
| 26 | Reparto abierto a la vez en los dos celulares con la cuenta de A (B no ve Reparto, prueba 8). Guarda uno y después el otro | El segundo no guarda y muestra "Alguien lo cambió mientras lo editabas", con los valores nuevos | Sí (la primera versión de la lista pedía hacerla con B, que no ve Reparto) |
| 27 | Guardar cualquier cosa | Tarda poco | Sí |

Para volver a invitar a B, A tuvo que poner a B en 0 en Reparto antes de sacarlo de Miembros: hoy son dos pasos.

## Prueba de sacar en un paso

Hecha el 2026-12-04 con el APK autónomo de la rama `sacar-en-un-paso` en los dos celulares, contra el remoto, después de aplicar 000019 y volver a subir `api`. La prueba remota (`npm run api:smoke:remote`) pasó entera.

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | A: agregar a C sin la app; Reparto A 50, B 30, C 20 | Queda guardado | Sí |
| 2 | A saca a C desde Miembros | La confirmación muestra A 62,5 y B 37,5; C sale y queda así | Sí |
| 3 | Sacar a otra persona cambiando antes a 60/40 | Sin sumar 100 no deja; queda 60/40 | Sí |
| 4 | Con A en los dos celulares, cambiar Reparto con la confirmación abierta en el otro | "Alguien lo cambió…" con la propuesta nueva, sin sacar a nadie | Sí |
| 5 | Cambiar Reparto y guardar | No aparece "Alguien lo cambió" | Sí |
| 6 | Guardar un miembro sin cambios | Vuelve sin error | Sí |
| 7 | B sale por su cuenta teniendo parte | Ve cómo queda sin poder cambiarlo, sale y su parte queda repartida | Sí |


## Fase 3b, entrega 1 (compras): cómo probarla

El proyecto remoto se pausó el 2026-12-08 por una semana sin uso (plan gratuito). Hay que reactivarlo desde el panel ("Restore project"), comprobar que las migraciones 000011–000019 y la función `api` siguen ahí, aplicar `20261209000020_purchases.sql` (`npx supabase db push --remote`) y volver a subir `api` (`npx supabase functions deploy api --remote`). Después, un APK nuevo (README → Compilar para Android). Ojo con el nombre del archivo: no repetir uno viejo de la carpeta de APK.

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | A: tocar **+**, cargar 1.250,50 en efectivo como común y guardar | Dice "Guardado." y "Cuenta en …" con el período de hoy; en Gastos aparece | Sí |
| 2 | A: cargar 100,00 en 3 cuotas con una tarjeta con resumen | Se ven 33,33 · 33,33 · 33,34 antes de guardar; en Gastos aparece la cuota 1/3 en este período y la 2/3 y 3/3 en los siguientes | Sí |
| 3 | A: cargar "Algunas personas" con B (privado) | B lo ve; C, no, ni en Gastos ni en el detalle | Sí |
| 4 | B: abrir un gasto común de A | No ve Editar ni Borrar (B no administra) | Sí |
| 5 | A: editar el concepto de una compra en cuotas con "Esta y las siguientes" | Cambia solo de esa cuota en adelante | Sí |
| 6 | A: borrar una cuota con "Solo esta cuota" | Desaparece de la lista; las otras quedan | Sí |
| 7 | A: "Mover al próximo resumen" en una compra con tarjeta | Pasa al período siguiente; "Volver al resumen anterior" la devuelve | Sí |
| 8 | A y B con el mismo gasto abierto; A lo cambia | B ve el cambio sin salir de la pantalla; si B estaba editando, ve "Alguien lo cambió mientras lo editabas" y no pierde lo escrito | Sí |
| 9 | A: probar una fecha de mañana | No deja guardar | Sí |
| 10 | Guardar un gasto | Tarda poco | Sí |

Hecha el 2026-12-09 con el APK `hogarly-fase-3b-entrega-1.apk` en los dos celulares, contra el remoto (000020 aplicada y `api` vuelta a subir; la prueba remota pasó). Salieron las 10.

Observación: la fecha "Otra" se escribe a mano (DD/MM/AAAA), sin calendario. Un selector necesita una librería nativa (hay que recompilar): queda para la construcción visual.

Sin señal (modo avión) no se prueba todavía: es la entrega 4.

## Fase 3b, entrega 2 (reintegros): cómo probarla

No hay migración nueva: solo subir `api` (`npx supabase functions deploy api --remote --yes`) y un APK nuevo. Si el proyecto remoto está pausado, reactivarlo antes ("Restore project" en el panel). Al copiar el APK a `~/Downloads/hogarly-apk/`, usar un nombre que no exista ya (una vez se instaló uno viejo con el mismo nombre).

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | A: **+** → "Reintegro", 10,00 en efectivo, sin compra original, categoría y común | "Guardado." y "Cuenta en …"; en Gastos aparece con monto negativo y la etiqueta "Reintegro" | Sí |
| 2 | A: abrir una compra común → "Registrar reintegro", 40,00 | No pide categoría ni reparto ("Copia la categoría y el reparto de la compra."); en el detalle de la compra aparece en "Reintegros" con el total reintegrado | Sí |
| 3 | A: **+** → "Reintegro" y buscar una compra de hace más de 20 cargas por su concepto o categoría | Aparece en la lista aunque sea vieja; elegirla y guardar la vincula | Sí |
| 4 | Reintegro de una compra en cuotas con partes desiguales (por ejemplo 70/30) | El reintegro se reparte 70/30 (partes negativas) | Sí |
| 5 | Reintegrar más de lo que costó la compra | Avisa "Con este reintegro superás lo que costó la compra." y deja guardar | Sí |
| 6 | Compra privada (A con B) y su reintegro | B lo ve; C no, ni en Gastos ni buscándolo | Sí |
| 7 | A: editar el monto de un reintegro | Se escribe en positivo, se ve negativo y las partes siguen proporcionales | Sí |
| 8 | A: borrar una compra con reintegros y elegir "Sí, borrarlos también"; en otra, "No, dejarlos" | En el primer caso desaparecen todos; en el segundo queda el reintegro, ahora sin compra visible | Sí |
| 9 | Reintegro con una fecha de un período anterior | Avisa que cambian sus totales; cuenta en el período de su fecha | Sí |
| 10 | Los dos celulares con la compra abierta; A registra un reintegro | B lo ve aparecer sin salir de la pantalla | Sí |
| 11 | Fecha de mañana | No deja guardar | Sí |

## Fase 3b, entrega 3 (fijos): cómo probarla

Hay una migración nueva (`20261211000021_recurring.sql`): `npx supabase db push --remote`, y volver a subir `api` (`npx supabase functions deploy api --remote --yes`). Si el proyecto remoto está pausado, reactivarlo antes ("Restore project" en el panel). Después, un APK nuevo con un nombre que no exista ya en `~/Downloads/hogarly-apk/`.

Los fijos no tienen tarea diaria: las ocurrencias de cada período se crean al guardar un fijo y al abrir **Gastos** (la app lo pide sola). Un fijo "automático" se confirma la próxima vez que alguien lo abre, ese día o después.

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | A: Gastos → **Fijos** → "Nuevo fijo": "Alquiler", 1.000,00, común, efectivo, regla "día" de dentro de un par de días | Guarda y vuelve; en "Para confirmar este período" aparece con su estimación y fecha; en Movimientos **no** hay ningún gasto nuevo | Pasó |
| 2 | A: "Confirmar" sin cambiar el monto | Dice "Guardado." y "Cuenta en …"; en Movimientos aparece el gasto de 1.000,00 repartido como el hogar; el fijo pasa a "Confirmado" | Pasó |
| 3 | A: otro fijo, "Confirmar" con otro monto (1.200,00) y elegir "Sí" a la estimación | El gasto sale por 1.200,00; al abrir el fijo, la estimación es 1.200,00 | Pasó |
| 4 | A: "Saltear" una pendiente y confirmar la pregunta | Pasa a "Salteado" y no suma a nada | Pasó |
| 5 | A: fijo con "Confirmar solo al llegar su día" y la regla en el día de hoy | Al volver a abrir Gastos queda "Confirmado" y el gasto está en Movimientos, sin tocar nada | Pasó |
| 6 | A: fijo "Algunas personas" 70/30 y confirmarlo | El gasto se reparte 70/30 en plata | Pasó |
| 7 | A: fijo con una persona privada (por ejemplo B); mirar desde C | C no ve el fijo, ni su pendiente, ni el gasto; B sí | Pasó |
| 8 | A: abrir un fijo → Editar → cambiar la estimación; mirar la pendiente | La pendiente toma la estimación nueva | Pasó |
| 9 | A: abrir un fijo → "Dejar de repetir este fijo" y confirmar | Dice cuándo terminó y deja de crear ocurrencias | Pasó |
| 10 | Los dos celulares abiertos en Fijos; A confirma una pendiente | B ve el cambio sin salir de la pantalla; abrir Gastos en los dos a la vez no duplica nada | Pasó |
| 11 | B (miembro común): abrir un fijo común de A | No ve Editar, Terminar, Confirmar ni Saltear | Pasó |

Hecha el 2026-12-12 en los celulares, contra el remoto, con la migración 000021 aplicada y `api` vuelta a subir. Pasaron las 11 pruebas.

## Fase 3b, entrega 4 (cola sin señal): cómo probarla

No hay migración: solo volver a subir `api` (`npx supabase functions deploy api --remote --yes`) y un APK nuevo con un nombre que no exista ya en `~/Downloads/hogarly-apk/`. Si el proyecto remoto está pausado, reactivarlo antes ("Restore project" en el panel).

Qué cambia: una **compra** cargada sin señal queda guardada en el celular y se envía sola, en orden, cuando vuelve (al abrir la app, al volver a ella, cada 30 segundos mientras haya algo esperando, o con "Enviar ahora"). Lo que la base rechaza queda en **Sin enviar** con el motivo. Los **reintegros** necesitan conexión. "Sin señal" se prueba con el modo avión.

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | A: modo avión; Gastos → "+" → un gasto común en efectivo | Dice "Guardado en el celular. Se envía solo cuando haya señal."; en Gastos e Inicio aparece "1 gasto esperando señal" | Pasó |
| 2 | A: sacar el modo avión y esperar hasta un minuto (o abrir "Sin enviar" → "Enviar ahora") | El aviso desaparece y el gasto aparece **una sola vez** en Movimientos | Pasó |
| 3 | A: modo avión; cargar dos gastos (uno en cuotas con tarjeta); volver la señal | Llegan en el orden en que se cargaron; las cuotas, con su "Cuenta en …" | Pasó |
| 4 | A: modo avión; "Reintegro" → un monto → Guardar | Avisa que los reintegros necesitan conexión y no queda nada en "Sin enviar" | Pasó |
| 5 | A: modo avión; cerrar la app del todo (sacarla de recientes) y abrirla | Entra, y el formulario de gasto tiene medios y categorías; cargar uno lo deja guardado | Pasó |
| 6 | A: abrir la app un día y, al otro, abrirla sin señal; cargar un gasto con "Hoy" | La fecha "Hoy" es la de ese día, no la del día anterior | Pasó |
| 7 | B: archivar un medio; mientras tanto A (sin señal) carga un gasto con ese medio; volver la señal | El gasto de A llega igual | Pasó |
| 8 | A: poner el reloj del celular un día adelante; sin señal cargar un gasto con "Hoy"; volver el reloj y la señal | Queda en "Sin enviar" con "La fecha no puede ser futura."; "Descartar" pregunta y lo saca | Pasó |
| 9 | A: con un gasto esperando, Configuración → "Cerrar sesión" | Pregunta ("Tenés 1 gasto sin enviar…"); "Volver" no cierra; confirmar cierra y, al volver a entrar, no queda nada sin enviar | Pasó |
| 10 | A cierra sesión y entra B en el mismo celular (con un gasto de A esperando antes de cerrar) | B no ve ni envía nada de A | Pasó |
| 11 | Los dos celulares con señal: A carga un gasto | B lo ve sin salir de la pantalla; no se duplica | Pasó |

Hecha el 2026-12-12 en los celulares, contra el remoto, con `api` vuelta a subir (sin migración). Pasaron las 11 pruebas.

## Fase 4, entrega 1 (Saldos): cómo probarla

Hay una **migración nueva** (`20261213000022_balances.sql`: dos consultas de lectura, no toca datos): `npx supabase db push --remote --dry-run` y, con el visto bueno, `npx supabase db push --remote --yes`. **No hay que volver a subir `api`.** Después, un APK nuevo con un nombre que no exista ya en `~/Downloads/hogarly-apk/`. Si el proyecto remoto está pausado, reactivarlo antes ("Restore project" en el panel).

Qué cambia: aparece la pestaña **Saldos** (después de "+"), con "Saldo exigible al período actual": una fila por persona con quien hay deuda ("Beto te debe …" / "Le debés … a Ana"). Tocar una fila abre el detalle gasto por gasto. Si el hogar es abierto, abajo aparece "Para saldar todo" con las menores transferencias. Pagos todavía no hay: es la entrega 2.

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | A: abrir la pestaña **Saldos** | Se ve el título "Saldo exigible al período actual" con las fechas del período; sin deudas dice "Sin deudas pendientes." | Pasó |
| 2 | A carga un gasto común de 100,00 en efectivo (paga A); B carga uno común de 30,00 en efectivo (paga B). Mirar Saldos en los dos | A ve "B te debe 35,00" y B ve "Le debés 35,00 a A" (50,00 − 15,00) | Pasó |
| 3 | Tocar esa fila | Dos renglones (100,00 → 50,00 y 30,00 → −15,00 según quién mire); el total de arriba es 35,00; tocar un renglón abre ese gasto; un gasto cargado sin concepto se nombra por su categoría | Pasó |
| 4 | A registra un reintegro del gasto de 100,00 (20,00) | El saldo baja 10,00 en los dos celulares, sin salir de la pantalla; el detalle muestra un renglón "Reintegro" con signo negativo | Pasó |
| 5 | Con todos los miembros abiertos y sin gastos privados: mirar abajo de Saldos | Aparece "Para saldar todo" con la transferencia (por ejemplo "B le paga 25,00 a A") | Pasó |
| 6 | A: Configuración → Perfil → "Tus gastos personales" → "Solo yo"; cargar un gasto **personal** de A | "Para saldar todo" desaparece para todos y nadie más ve ese gasto en ningún detalle | Pasó |
| 7 | A: una compra con tarjeta que cae en un período que todavía no empezó (el resumen cierra en el período siguiente) | El saldo **no** cambia (la app ya dice "Cuenta en …" al guardar) | Pasó |
| 8 | A (administra): Configuración → **Reparto** → "Dividir gastos y llevar saldos" → **No** | La pestaña Saldos desaparece; al volver a prenderlo, vuelve con los mismos números | Pasó |
| 9 | A (responsable de un miembro sin conexión o del fondo): mirar Saldos | Arriba hay un selector ("Yo" y los nombres de a quienes tiene a cargo); al elegir el fondo se ven sus saldos | Pasó |
| 10 | A: abrir Saldos con señal, luego modo avión y volver a abrir la pestaña | Se ven los últimos saldos con "Última lectura: …" | Pasó |

Hecha el 2026-12-12 en los celulares, contra el remoto, con la migración 000022 aplicada (`api` sin cambios) y el APK `hogarly-fase-4-entrega-1b`. Pasaron las 10 pruebas.

## Fase 4, entrega 2 (Pagos): cómo probarla

Hay **migraciones nuevas** (`20261214000023_payments.sql` y `20261215000024_payments_own_receipt.sql`) y **hay que volver a subir `api`** (seis operaciones de pagos). En este orden: `npx supabase db push --remote --dry-run`; con el visto bueno, `npx supabase db push --remote --yes`; `npx supabase functions deploy api --remote --yes`; y después el APK nuevo en los dos celulares. Si el proyecto remoto está pausado, reactivarlo antes ("Restore project" en el panel).

Qué cambia: en el detalle de una persona (Saldos → tocar su fila) aparece **"Registrar un pago"** si le debés, o **"Me pagaron"** si te debe. En Saldos, arriba, una sección **"Pagos"** con lo que está por confirmar y lo rechazado. El saldo baja **solo cuando se confirma**.

Para probar, A y B necesitan una deuda entre ellos (B le debe a A). "Sin app" es un miembro sin conexión del que A es responsable.

| # | Qué hacer | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | B: Saldos → A → "Registrar un pago". Guardar sin cambiar nada | El monto viene con lo que debe; dice "Falta que lo confirmen"; el saldo **no** cambia; en los dos celulares, arriba de Saldos, aparece "Pago de B a A" por confirmar; en el detalle, B ve "Ya hay … por confirmar" | Pasó |
| 2 | B: en ese pago tocar "Editar", cambiar el monto a la mitad y la nota, guardar | Se ve el monto y la nota nuevos en los dos | Pasó |
| 3 | A: tocar "Confirmar" | El saldo baja esa mitad en los dos, sin salir de la pantalla; el pago deja la sección "Pagos" y queda en el detalle como "Confirmado" | Pasó |
| 4 | A: en el detalle, "Deshacer confirmación" | El saldo vuelve a subir y el pago vuelve a "Por confirmar" | Pasó |
| 5 | A: "Rechazar" y escribir por qué | B ve "Rechazado: …" con la nota, arriba de Saldos; A ya no lo ve ahí; el saldo no cambia | Pasó |
| 6 | B: registrar otro pago y tocar "Cancelar el pago" | Pregunta antes; al confirmar, desaparece de los dos | Pasó |
| 7 | A: Saldos → B → "Me pagaron", guardar | Nace "Confirmado" y el saldo baja en los dos al momento | Pasó |
| 8 | B: "Registrar un pago", fecha "Otra" con una de mañana | Dice que la fecha no puede ser futura y "Guardar" queda apagado | Pasó |
| 9 | B en modo avión: registrar un pago y guardar | "No hay señal. Los pagos necesitan conexión…"; no se guarda nada | Pasó |
| 10 | A carga un gasto común en efectivo eligiendo que **pagó "sin app"**. B registra un pago a "sin app" | A (responsable) ve "Confirmar" y al tocarlo baja el saldo de B con "sin app" | Pasó |
| 11 | A: con A debiéndole a "sin app", Saldos → "sin app" → "Registrar un pago" | A **no** ve "Confirmar" en ese pago; B sí, y al tocarlo baja el saldo | Pasó |
| 12 | A: con "sin app" debiéndole a A, Saldos → "sin app" → "Me pagaron" | Nace "Confirmado" y el saldo baja, sin pedirle nada a B | Pasó |

Hecha el 2026-12-12 en los celulares, contra el remoto, con las migraciones 000023 y 000024 aplicadas, `api` vuelta a subir y el APK `hogarly-fase-4-entrega-2b`. Pasaron las 12 pruebas.

## Monedas, entrega 1: cómo publicarla

Cada gasto, fijo, pago y tope pasa a guardar su moneda; lo ya cargado queda en la del hogar. En la app no cambia nada a la vista: elegir o corregir la moneda llega en la entrega 2. **En este orden**, porque la app nueva no funciona contra la base vieja. Con el visto bueno de quien es dueño del hogar.

1. En la app, **Saldos**: anotar (o sacar captura de) cada importe. Y comprobar que la actualización le va a llegar al APK instalado: `npx expo-updates fingerprint:generate --platform android` tiene que dar el mismo `hash` que `unzip -p hogarly-rediseno-3.apk assets/fingerprint`. Si no coincide, no seguir.
2. `npx supabase db push --remote --dry-run`. Tiene que listar solo `20261216000025_currencies.sql`.
3. `npx supabase db push --remote --yes`. Termina sin errores.
4. `npx supabase functions deploy api --remote --yes`. Termina sin errores.
5. La actualización de la app, con los tres comandos de [Actualizaciones a distancia](#actualizaciones-a-distancia) (`-m "monedas, entrega 1"`).
6. En cada celular: abrir, cerrar del todo y volver a abrir. En **Configuración**, abajo, tiene que aparecer la fecha de esta actualización (si sigue la anterior, no llegó). **Saldos** tiene que mostrar los mismos importes del paso 1.

La app sin actualizar sigue andando mientras el hogar use una sola moneda y no cambie la predeterminada. Antes de usar una segunda moneda, los dos celulares tienen que estar corriendo esta actualización (paso 6): tener instalado el APK no alcanza.

`node scripts/check-currency-migration.mjs` comprueba en local, sobre datos de prueba, que la migración no mueve ningún saldo.

## Monedas, entrega 2: cómo publicarla y probarla

Se puede elegir la moneda al cargar, corregir la de un gasto y cambiar la predeterminada. **Antes de publicarla, los dos celulares tienen que estar corriendo la entrega 1** (paso 6 de la sección anterior): con esta, uno sin actualizar mostraría importes en una moneda que no es. En este orden, con el visto bueno de quien es dueño del hogar:

1. Comprobar que la actualización le va a llegar al APK instalado: `npx expo-updates fingerprint:generate --platform android` tiene que dar el mismo `hash` que `unzip -p hogarly-rediseno-3.apk assets/fingerprint`. Si no coincide, no seguir.
2. `npx supabase db push --remote --dry-run`. Tiene que listar solo `20261217000026_currency_occurrences.sql`.
3. `npx supabase db push --remote --yes`. Termina sin errores.
4. `npx supabase functions deploy api --remote --yes`. Termina sin errores.
5. La actualización de la app, con los tres comandos de [Actualizaciones a distancia](#actualizaciones-a-distancia) (`-m "monedas, entrega 2"`).
6. En cada celular: abrir, cerrar del todo y volver a abrir, y fijarse en **Configuración**, abajo, que esté la fecha de esta actualización.

Probar con importes chicos y borrar después lo cargado:

| # | Caso | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | Cargar un gasto común: tocar la moneda, buscar "dolar", elegir USD y un importe | El código junto al monto dice USD y el gasto se ve en USD en Gastos | |
| 2 | Saldos después del 1 | El importe en ARS no cambió y aparece uno en USD, sin sumarse | |
| 3 | Editar un gasto en ARS y cambiarlo a USD | El monto queda vacío; volver a ARS lo repone. Si es compartido, pide confirmar | |
| 4 | Editar un gasto en cuotas, y uno con reintegros | Con "esta cuota" o con reintegros no deja cambiar la moneda, y dice por qué | |
| 5 | Desde el detalle con esa persona, registrar un pago en USD | Baja solo la deuda en USD | |
| 6 | Cargar sin señal un gasto en USD y volver a tener señal | Se envía y queda en USD | |
| 7 | Confirmar un fijo en otra moneda | Pide el monto de nuevo; el fijo sigue en la suya | |
| 8 | Cambiar la moneda de un fijo | Lo ya confirmado sigue en la anterior; lo pendiente pasa a la nueva | |
| 9 | Configuración → El hogar → Moneda predeterminada (con quien administra) | Lo nuevo nace en esa moneda; lo ya cargado no cambia. Quien no administra no ve la fila | |

## Inicio, entrega 1: cómo publicarla y probarla

Inicio muestra cuánto queda del tope, lo que espera algo tuyo, el saldo por persona, lo que viene y lo último. No cambia la base ni la función `api`: alcanza con la actualización de la app. Con el visto bueno de quien es dueño del hogar:

1. Comprobar que la actualización le va a llegar al APK instalado: `npx expo-updates fingerprint:generate --platform android` tiene que dar el mismo `hash` que `unzip -p hogarly-rediseno-3.apk assets/fingerprint`. Si no coincide, no seguir.
2. La actualización, con los tres comandos de [Actualizaciones a distancia](#actualizaciones-a-distancia) (`-m "inicio, entrega 1"`).
3. En cada celular: abrir, cerrar del todo y volver a abrir.

Probar con importes chicos y borrar después lo cargado. El tope queda puesto: no se puede quitar, sí cambiar.

| # | Caso | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | Con quien administra: Configuración → El hogar → Tope, poner un poco más de lo que ya se gastó | Inicio muestra lo que queda, hasta qué día, la barra y Gastado / Tope | |
| 2 | Cargar un gasto común que llegue al 75 % del tope | El bloque pasa a ámbar | |
| 3 | Cargar otro que lo pase | Pasa a rojo y dice por cuánto | |
| 4 | Un fijo del período sin confirmar | Se resta de lo que queda y aparece como "Fijos sin confirmar", sin cambiar el color | |
| 5 | Cargar un gasto común en otra moneda | Sale en un renglón aparte, sin sumarse | |
| 6 | Cargar una compra en cuotas | Los meses siguientes aparecen en "Lo que viene" | |
| 7 | Registrar un pago desde el otro celular | En Inicio aparece la tarjeta para confirmarlo, y al confirmar cambia el saldo por persona | |
| 8 | Entrar con quien no administra | Ve el mismo tope y el mismo gastado; no tiene la fila Tope | |
| 9 | Abrir Inicio sin señal | Se ve lo último leído | |

## Ayuda, contacto y tema: cómo publicarla y probarla

Las explicaciones pasan detrás de una "i", suma "Cómo funciona" y "Acerca de Hogarly" (con "Escribinos") en Configuración, deja elegir tema claro u oscuro y oculta "Avisos" en Mi perfil hasta que existan. No cambia la base ni `api`, y no pide APK nuevo. Sale de la rama de "Pantallas como en el boceto", así que la actualización trae también esas pantallas. Con el visto bueno de quien es dueño del hogar:

1. Comprobar la huella, como en la sección de abajo. Si no coincide, no seguir.
2. La actualización, con los tres comandos de [Actualizaciones a distancia](#actualizaciones-a-distancia) (`-m "ayuda, contacto y tema"`).
3. En cada celular: abrir, cerrar del todo y volver a abrir.

| # | Caso | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | Tocar cada "i": editar un gasto, un reintegro desde un gasto, Tope, Sin enviar, Reparto, Mi perfil, Período, Invitaciones, una tarjeta y un fijo nuevo | Sube una hoja con la explicación; se cierra con la cruz, tocando afuera o con el botón atrás | |
| 2 | Tarjeta de crédito nueva, elegir "A mano" | Aparece la "i" junto a la regla y explica cómo se estima | |
| 3 | Configuración → Cómo funciona, con la letra del celular en grande | Doce temas; cada uno se lee entero | |
| 4 | Acerca de Hogarly → Escribinos | Se abre la app de mail con el destino, el asunto "[Contacto desde Hogarly]" y la versión abajo | |
| 5 | Configuración → Tema → Claro, Oscuro y Como el celular | Cambia al tocar, también la barra de botones de Android y el calendario (el teclado puede seguir al del celular) | |
| 6 | Elegir un tema, cerrar la app y abrirla; después cerrar sesión y entrar | Se mantiene; no se ve primero el otro tema | |
| 7 | En claro, recorrer Inicio, Gastos, Cargar, Saldos, un detalle y Configuración | Todo se lee | |
| 8 | Mi perfil | No aparece "Avisos" | |

## Pantallas como en el boceto: cómo publicarla y probarla

Cambia cómo se ven Gastos, el detalle con una persona y Cargar/editar, y suma arrastrar hacia abajo para actualizar. No cambia la base. Las pantallas llegan con la actualización de la app; además, `api` cambia para que el Efectivo de un hogar **nuevo** reparta según la regla del hogar (`npx supabase functions deploy api --remote --yes`, con su visto bueno). Un hogar ya creado se cambia en Configuración → Medios de pago → Efectivo → "Regla del hogar". Con el visto bueno de quien es dueño del hogar:

1. Comprobar que la actualización le va a llegar al APK instalado: `npx expo-updates fingerprint:generate --platform android` tiene que dar el mismo `hash` que `unzip -p hogarly-rediseno-3.apk assets/fingerprint`. Si no coincide, no seguir.
2. La actualización, con los tres comandos de [Actualizaciones a distancia](#actualizaciones-a-distancia) (`-m "pantallas como en el boceto"`).
3. En cada celular: abrir, cerrar del todo y volver a abrir.

Probar con importes chicos y borrar después lo cargado.

| # | Caso | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | Mirar Gastos y, en Inicio, los últimos movimientos | Cada gasto en su tarjeta; en Gastos dice categoría, quién pagó y el alcance; la cuota va junto al nombre y el reintegro en verde | |
| 2 | Saldos → tocar a una persona que te debe | El nombre, el número y "te debe al período actual"; lo que suma va sin signo y lo que resta, con "−" y en verde | |
| 3 | El mismo detalle desde el otro celular | "le debés al período actual", con los signos al revés | |
| 4 | Cargar un gasto sin concepto, y otro tocando "Agregar concepto" | Monto grande al centro; el botón dice "Guardar gasto"; los dos quedan guardados | |
| 5 | Desde un gasto, registrar un reintegro | Arriba dice "Reintegro" y el botón "Guardar reintegro" | |
| 6 | Editar un gasto que tiene concepto | El campo del concepto ya está a la vista; "Cancelar" cierra la edición | |
| 7 | Con la letra del celular en grande, cargar un monto de diez cifras | El monto se lee entero | |
| 8 | Arrastrar hacia abajo en Inicio, Gastos, Saldos y el detalle | Gira el indicador y se apaga; en Cargar no pasa nada | |
| 9 | Modo avión y arrastrar | El indicador se apaga y queda lo último leído | |

## Rediseño, entrega 3 (el resto): cómo probarla

Llega con `eas update` (ver "Actualizaciones a distancia"): abrir la app, cerrarla del todo y abrirla de nuevo. No pide APK nuevo. Probar en claro y en oscuro.

| # | Caso | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | Gastos → Movimientos | Agrupados por día ("Hoy", "Ayer", fecha), con ícono, e importe a la derecha. Las flechas cambian de período | |
| 2 | Un reintegro y un gasto privado | El reintegro en negativo y los dos con su etiqueta | |
| 3 | Gastos → Fijos | Cada pendiente en una tarjeta con "Confirmar" y "Saltear" adentro | |
| 4 | Detalle de un gasto en cuotas | Monto grande, datos en filas y el reparto por persona. Editar, mover, reintegro y borrar siguen | |
| 5 | Saldos | Bloque de color con "Te deben", "Debés", "Están a mano" o "En total quedás en cero", y una tarjeta por persona | |
| 6 | Saldos de alguien a cargo | El bloque habla de esa persona | |
| 7 | Detalle con una persona | Saldo arriba, botón de pago, pagos por confirmar y "De dónde sale" | |
| 8 | Registrar un pago y confirmarlo desde el otro celular | Dice "Lo recibí" y "No lo recibí" (o "{nombre} lo recibió" si se confirma por otro) | |
| 9 | Configuración como administrador y como miembro | "Tu cuenta" y "El hogar"; el miembro no ve Reparto, Invitaciones ni Período | |
| 10 | Miembros, Invitaciones, Medios, Categorías | Listas en tarjetas; se puede dar de alta y editar como antes | |
| 11 | Un resumen de tarjeta | Las fechas se eligen en el calendario; se confirma o se guardan como antes | |
| 12 | Cerrar sesión y volver a entrar | La pantalla de ingreso y la sesión funcionan | |
| 13 | Sin señal | Saldos dice cuándo se leyó; "Sin enviar" muestra cada gasto con sus botones | |
| 14 | Letra del celular al máximo | Los importes bajan de renglón; nada se corta | |

## Rediseño, entrega 2 (Cargar): cómo probarla

Llega con `eas update` (ver "Actualizaciones a distancia"): abrir la app, cerrarla del todo y abrirla de nuevo. Los dos celulares necesitan el APK `hogarly-rediseno-3.apk`. Probar en claro y en oscuro.

| # | Caso | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | Un gasto común de hoy | Monto, categoría y Guardar. La fecha dice "Hoy" y el medio es el de siempre | |
| 2 | Con el teclado abierto | "Guardar" sigue a la vista. En las hojas de Cuotas, Reparto, "Todas" y compra original se ve lo que se escribe | |
| 3 | Configuración → Categorías | Se elige un ícono al crear y al editar, y se ve en la grilla | |
| 4 | Más de 8 categorías | La grilla muestra 7 y "Todas"; en "Todas" se busca sin acentos y la elegida queda marcada | |
| 5 | Fecha: Ayer y "Otra fecha" | Se abre el calendario, no deja elegir días futuros y la fila muestra el día | |
| 6 | Pagado con → Cambiar | Se elige el medio y, si tiene, la tarjeta adicional | |
| 7 | Cuotas | La fila dice cuántas y debajo se ven los montos | |
| 8 | Reparto "Algunas personas" mal completado | La fila lo dice en rojo y Guardar queda apagado | |
| 9 | Reintegro de una compra | Se busca y se elige en la hoja; no pide categoría ni reparto | |
| 10 | Editar un gasto sin tocar el reparto | Dice "Sin cambios" y el reparto no cambia | |
| 11 | Un fijo: alta, edición y confirmación | Mismas piezas que Cargar | |
| 12 | Botón atrás del celular con una hoja abierta | Cierra la hoja, no la pantalla | |
| 13 | Sin señal | Se carga un gasto y queda en "Sin enviar" | |
| 14 | Letra del celular al máximo | Grilla y filas se leen enteras | |
| 15 | Saldos → Registrar un pago | La fecha usa la misma fila y el calendario | |
| 16 | "+ Nueva", arriba de la grilla (quien administra) | Se crea con nombre e ícono y queda elegida, sin perder lo que ya se había escrito | |

## Rediseño, entrega 1 (estilo base): cómo probarla

Pide un APK nuevo (`hogarly-rediseno-3.apk`): suma librerías nativas, el ícono y la pantalla de arranque. Instalarlo **en los dos celulares, encima del anterior** (sin desinstalar). El APK viejo deja de recibir actualizaciones a distancia.

Antes de instalar, en un celular: modo avión, cargar un gasto y dejarlo en "Sin enviar".

| # | Caso | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | Instalar encima | Abre con la misma cuenta y el mismo hogar | |
| 2 | El gasto cargado sin señal | Sigue en "Sin enviar" y sale al recuperar la señal | |
| 3 | Celular en claro | Inicio, Gastos, Cargar, Saldos, un detalle, Configuración: verde y tarjetas, todo se lee | |
| 4 | Celular en oscuro | Las mismas, en oscuro; ningún texto negro sobre fondo oscuro, al escribir se ve el cursor, y no hay destellos blancos al cambiar de pantalla | |
| 5 | Cambiar el modo con la app abierta | La app cambia sola, también la barra de botones de Android (si no, cerrar y abrir) | |
| 6 | Ir a Inicio y volver a otra pestaña | La hora y la batería se leen en las dos | |
| 7 | Letra del celular al máximo | Inicio y la barra de abajo se ven enteros, y el botón Cargar no toca el borde | |
| 8 | Pantallas interiores | La flecha de arriba vuelve a la anterior | |
| 9 | Hogar sin "Dividir gastos y saldos" | La barra no tiene Saldos | |
| 10 | Cargar un gasto | Pide los mismos toques que antes | |
| 11 | Ingreso (cerrar sesión y entrar) | La pantalla de ingreso se ve con el estilo nuevo y entra | |
| 12 | Ícono en el celular | La H con techo, sobre verde; entera dentro del círculo, y se llama Hogarly | |
| 13 | Abrir la app cerrada, en claro y en oscuro | Pantalla verde con el ícono al centro, sin destello blanco, y después la app | |
| 14 | Abrir la app sin señal | La pantalla verde se va y se ve el aviso con "Reintentar" | |


## Avisos push: cómo publicarlos y probarlos

Suma `expo-notifications` en la app (pide **APK nuevo** porque cambia la huella nativa), reactiva **Avisos** en Mi perfil, borra el token al cerrar sesión (`deletePushToken`) y suma el tema **Avisos** a "Cómo funciona". En remoto requiere desplegar las migraciones `20261220000029_notifications_outbox.sql` y `20261221000030_push_tokens_delete.sql`, ambas funciones (`api` y `send-notifications`), credenciales FCM v1 en EAS y la tarea programada.

Pasos (en este orden):

1. **FCM v1 (una sola vez):** en Firebase Console → app Android `com.hogarly.app` → descargar `google-services.json` en la raíz del repo (ignorado por git) y subir la clave privada de cuenta de servicio con `npx eas-cli credentials -p android` (perfil `preview` → FCM V1).
2. **Base remota:** `npx supabase db push --remote --dry-run` y, con el visto bueno, `npx supabase db push --remote --yes`.
3. **Funciones remotas:** `npx supabase functions deploy api --remote --yes` y `npx supabase functions deploy send-notifications --remote --yes`.
4. **Secreto de la tarea programada:** `scripts/notify-secret.sh` (una vez por entorno). La migración `scheduled_notices` crea la tarea, que corre cada hora y no hace nada sin ese secreto. `EXPO_ACCESS_TOKEN` es opcional.
5. **APK nuevo:** compilar `preview` e instalarlo encima del anterior en los dos celulares.

| # | Caso | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | Abrir la app y aceptar el permiso de notificaciones | En `public.push_tokens` aparece el `ExponentPushToken[...]` de esa cuenta | |
| 2 | Desde el otro celular, registrar un pago | Llega "Pago por confirmar"; al tocarlo abre Saldos | |
| 3 | Confirmar o rechazar el pago | Llega "Pago confirmado" o "Pago rechazado" al otro celular | |
| 4 | Cargar un gasto común que alcance un umbral del tope | Llega "Tope del hogar..."; al tocarlo abre Inicio | |
| 5 | Apagar Avisos en Mi perfil y repetir un evento | No llega el aviso | |
| 6 | Bloquear notificaciones en ajustes del sistema y abrir Mi perfil con Avisos en Sí | Muestra el aviso y el enlace "Abrir ajustes del celular" | |
| 7 | Cerrar sesión y entrar con otra cuenta en el mismo celular | El token anterior se borra y la cuenta nueva guarda el suyo sin error | |
| 8 | Configuración → Cómo funciona | Aparecen 13 temas, incluyendo "Avisos" | |

## Arreglos de la revisión del MVP: publicar y probar

No pide APK nuevo (no cambia la huella). Cambia la base (migraciones 32 a 34) y las tres funciones. En este orden:

1. `npx supabase db push --remote --dry-run` y, si son las tres esperadas, `npx supabase db push --remote --yes`.
2. `npx supabase functions deploy api --remote --yes`, lo mismo con `send-notifications` y `delete-account`.
3. `scripts/notify-secret.sh`, en una terminal.
4. La actualización, como en "Actualizaciones a distancia".

| # | Caso | Qué tiene que pasar | Resultado |
|---|---|---|---|
| 1 | Configuración → Tope | Aparece "Avisar al llegar a (%)" con los porcentajes; se cambian y se guardan | |
| 2 | Cargar un gasto común desde un celular | Al otro le llega el aviso; a quien cargó, solo desde el primer porcentaje | |
| 3 | Gastos → lupa, buscar una compra en cuotas | Aparece una sola vez | |
| 4 | Análisis → Transferencias | "Quién le tenía que pasar a quién", de a dos personas | |
| 5 | Mi perfil → Borrar mi cuenta, con saldos (sin confirmar) | Muestra el aviso o el motivo del bloqueo; cancelar | |
| 6 | Un resumen estimado con cierre ya pasado, app cerrada, entre las 9 y las 21 | Llega "Confirmar cierre de resumen" dentro de la hora | |
