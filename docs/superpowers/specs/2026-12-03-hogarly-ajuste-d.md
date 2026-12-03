# Hogarly: ajuste del diseño, reglas en TypeScript (opción D)

Fecha: 3 de diciembre de 2026 · Estado: **aprobado el 3 de diciembre de 2026**

Cambia las secciones 3, 4, 10, 11 y 12 del [diseño](2026-12-02-hogarly-design.md), que ya lo incorporan. Este documento queda como registro de la decisión y con el detalle.

Misma convención: **[D]** decisión tuya, **[P]** propuesta que no objetaste, **[N]** decisión nueva mía. Lo [N] está resumido en la sección 11.

## 1. Qué cambia y por qué

El diseño eligió la opción A: las reglas en funciones de PostgreSQL. En las fases 1 y 2 eso dejó reglas escritas dos veces (en SQL y en la app) y SQL difícil de probar y de cambiar. Descartaste seguir así y también un backend propio completo [D].

**Opción D [D]:** las reglas de negocio se escriben una sola vez, en TypeScript, en `src/domain`. Las usan la app (para mostrar y para la previa) y **una sola Edge Function**, `api`, que es la única que escribe. La base guarda la integridad, la privacidad, el todo o nada y las lecturas.

La prueba en el proyecto remoto (3 de diciembre, borrada después) confirmó que:

- la función se publica importando archivos de `src/domain`;
- se conecta por el pooler de transacciones de São Paulo con un rol propio que no saltea RLS;
- actúa como quien llama, y sin identidad no ve nada;
- si la función olvida una regla, la restricción de la base igual la rechaza;
- una falla a mitad deshace todo, y dos guardados a la vez se ordenan;
- tarda unos 120 ms por llamada desde el celular, y entre 160 y 320 ms la primera.

## 2. Quién decide qué

| Dónde | Qué | Ejemplos |
|---|---|---|
| **`src/domain`** (TypeScript puro, sin red ni base) | Toda decisión: qué se calcula, quién puede, qué pasa después | Reparto y redondeo, cuotas, reglas de fecha, períodos y resúmenes, quién administra un medio, qué impide salir, estados de un pago |
| **Función `api`** | Lee lo necesario, llama a `src/domain`, escribe todo junto | `setHouseholdSplit`, `savePaymentMethod`, `createPurchase` |
| **Base** | Lo que, roto, sería un fracaso del diseño (sección 1 del diseño) | Ningún dato entre hogares, privacidad, sumas y signos del reparto, al menos un administrador, sin fechas futuras, quién cargó |
| **App** | Muestra, junta lo que se escribe y llama a `api`. Usa `src/domain` para mostrar y para la previa | Cuánto falta para el 100 %, la fecha del próximo período, qué botones habilitar |

**Criterio para la base [N]:** queda en la base una regla solo si es un **invariante** (vale siempre, en cualquier hogar, sin importar el flujo) y romperlo dejaría plata mal sumada o datos a la vista de quien no corresponde. La base no decide: rechaza lo imposible. Esas pocas reglas existen en los dos lados a propósito, como red, y una prueba controla que la red rechace cuando la función se equivoca.

Quedan en la base:

- **Restricciones y disparadores:** sumas del reparto del hogar y de cada gasto, signos, `is_date_rule`, relaciones con `household_id`, unicidades.
- **Al menos un administrador:** hoy lo controlan las funciones (`check_has_admin`). Pasa a ser un disparador diferido, como la suma del reparto [N].
- **Sin fechas futuras** en gastos, reintegros y pagos, con la zona horaria del hogar [D] (fase 3).
- **Quién cargó, editó o borró:** lo completa la base desde la sesión, para que nadie firme por otro [P].
- **Ayudantes de RLS:** `my_household_id`, `my_member_id`, `is_admin`, `my_represented_ids`, `my_payable_ids`, `has_share`, `can_see_*`, `household_is_open`.
- **Identidad:** `google_email` y `my_email`. El email sale de la identidad verificada por Google, nunca de un parámetro.
- **Consultas sobre datos que quien llama no ve:** `my_balances` y las de la fase 4 (`balance_breakdown`, `household_transfers`, totales). Solo suman montos ya guardados; el reparto se decidió en TypeScript al cargar.

**Permisos dentro del hogar [N]:** quién administra qué (administrador, titular, responsable) es una regla de negocio y vive en `src/domain`. La base garantiza el límite del hogar y la privacidad, no los roles. Si la función olvida un control de rol, un miembro podría cambiar algo de **su propio** hogar que no le toca. Nunca podría ver ni tocar otro hogar ni un privado ajeno. Las pruebas de la función cubren cada permiso.

## 3. La función `api`

- **Una sola función**, con una operación por acción del usuario. Se llama con `POST { op, input }` [N].
- **Contrato compartido:** cada operación tiene su tipo de entrada y de salida en `src/domain/api`. La función valida la entrada contra ese mismo esquema; la app no arma nombres de parámetros a mano.
- **Respuesta:** `{ ok: true, result }` o `{ ok: false, error: { key, ...datos } }`. `key` es una de las claves de `src/domain/errors.ts` (`no_permission`, `split_total`, `stale`, `already_exists`, `not_found`…). La función traduce los errores de la base (`23505`, `23514`, `28000`…) a esas claves; **la app nunca mira un código de PostgreSQL** [N]. Los textos de cada clave están en `src/i18n`.
- **Identidad:** la función verifica la firma del token y su vencimiento, aunque Supabase ya lo verifique antes de llamarla. Pasa los datos verificados a la base con `set_config('request.jwt.claims', …, true)`, solo dentro de la transacción. La prueba mostró que la conexión no recuerda la identidad de la llamada anterior.
- **Una transacción por llamada:** todo o nada. Bloquea el hogar solo cuando hay que crear algo que otro podría crear a la vez (períodos, resúmenes) o cuando cambia algo de todo el hogar (el reparto). Lo que ya existe se lee sin esperar, como ya rige.
- **El reloj es el del servidor:** "hoy" sale de la hora del servidor y la zona del hogar. La app no usa el reloj del celular para decidir; solo propone la fecha de un gasto nuevo [N].
- **Reenviar no duplica:** las operaciones de crear aceptan un id generado por el celular. Si ya existe, devuelven lo que hay (sección 8 del diseño).
- **Lecturas:** siguen directas a la base, con RLS, desde la app. Las que hoy crean filas al leer (`current_period`, `prepare_statements`) pasan a ser operaciones de `api`.

## 4. El rol de la API

- `hogarly_api`: rol de ingreso, **sin** permiso para saltear RLS, miembro de `authenticated`. Lee lo mismo que cualquier usuario. El rol `postgres` no se usa nunca: saltea RLS [N].
- **Contraseña [N]:** distinta por entorno. Vive solo en el secreto `API_DB_URL` de la función, dentro de Supabase. No va en el repo, ni en `.env`, ni en la app: la app nunca habla con la base con contraseña, solo con el token de la sesión.
  - La migración crea el rol sin contraseña. Un script la genera al azar y, en un solo paso, la asigna al rol y la guarda como secreto, sin mostrarla. Nadie necesita conocerla: si hace falta otra, se genera de nuevo.
  - Para asignarla se usa una vez la conexión de administrador de la base. La contraseña de `postgres` que generó Supabase es esa llave maestra, porque saltea RLS. Queda en un gestor de contraseñas y no la usa ninguna pieza de la app.
- **Escritura:** cada tabla recibe permisos por columna para `hogarly_api` y una política de escritura **para ese rol**, con el límite del hogar y, donde corresponde, la privacidad. Por ejemplo, `household_members`: update de `display_name`, `role`, `guardian_member_id`, `split_weight`, `status`, solo en mi hogar.
- **`authenticated` pierde toda escritura [N]:** hoy escribe directo categorías, algunos datos del hogar, el tope y los tokens de avisos. Pasan a `api`, para que haya un solo camino. También pierde `execute` sobre las funciones `public` que se reemplazan.
- **Casos sin hogar:** crear un hogar, ver una invitación y aceptarla ocurren cuando quien llama todavía no es miembro. Cada uno lleva una política propia y angosta: insertar un hogar si no tengo; insertar o reclamar mi propio miembro solo con una invitación vigente a mi email; leer invitaciones dirigidas a mi email.
- Una prueba pgTAP controla que `hogarly_api` no tenga permisos que no figuran acá y que `authenticated` no pueda escribir nada.

## 5. Ediciones a la vez

Ya decidido [D] (sección 4 del diseño). Con la D se hace así:

- **Campos sueltos** (perfil, nombre del hogar, una categoría): la app manda solo lo que cambió y la función actualiza solo esas columnas. Gana el último.
- **Lo que se guarda junto** lleva un número de versión: el reparto del hogar, un medio con sus datos, una tarjeta, las fechas de un resumen, un gasto con sus partes, un fijo, un pago. La app manda la versión que abrió y la función escribe solo si sigue igual. Si no, responde `stale` y la app muestra "Alguien lo cambió mientras lo editabas" con lo nuevo.
- La versión la sube **la base**, con un disparador, cada vez que cambia algo de ese grupo, sin importar quién escribió [N]. Cada grupo tiene su propia versión: cambiar el nombre del hogar no invalida un reparto abierto.

## 6. Realtime

Es la primera tarea de la fase 3 [D]. Reemplaza `useRefetchOnNavigation`, que relee todo lo abierto en cada cambio de pantalla.

- **Desde la base, no desde la función [N]:** un disparador en cada tabla que la app lee manda al canal privado `hogar:<id>` solo el nombre de la tabla. Así avisa aunque la fila se cambie por otro camino. No viaja ningún dato: quien recibe vuelve a leer con RLS.
- Solo los miembros activos de ese hogar pueden escuchar su canal, con una política sobre los mensajes de Realtime. En el proyecto se apaga el acceso a canales públicos: sin eso, cualquiera con la clave pública de la app puede abrir canales y mandar mensajes, aunque no vea datos.
- La app tiene una tabla de "tabla → consultas a releer" y relee solo esas.
- Hay que comprobar en la fase 3 que el plan gratuito y la versión de Supabase permiten canales privados enviados desde la base. Si no, la alternativa es que `api` avise después de confirmar.

## 7. Pasar lo de hoy a la D

**Antes de que existan los gastos [D]**, para que nunca convivan dos estilos. Cada área se pasa entera, en este orden, y en la misma migración se borra la función SQL que reemplaza:

| Área | Funciones SQL que se van | Operaciones de `api` |
|---|---|---|
| Hogar y período | `create_household`, `set_period_rule`, `current_period`, `ensure_cycle_for_date`, `ensure_cycle_for_seq`, `add_cycle`, reglas de fecha (`resolve_date_rule`, `next_occurrence`, `last_occurrence`, `month_start`) | `createHousehold`, `setPeriodRule`, `currentPeriod`, `updateHousehold` (nombre, saldos, conteo, zona) |
| Perfil y miembros | `set_my_profile`, `set_household_split`, `add_unconnected_member`, `update_member`, `deactivate_member`, `enable_fund`, `leave_household`, `initial_weight`, `check_guardian`, `check_has_admin`, `require_admin`, `require_member` | `setMyProfile`, `setHouseholdSplit`, `addUnconnectedMember`, `updateMember`, `deactivateMember`, `enableFund`, `leaveHousehold` |
| Invitaciones | `create_invitation`, `revoke_invitation`, `preview_invitation`, `accept_invitation`, `check_claimable` | las mismas, en camelCase |
| Medios y resúmenes | `save_payment_method`, `save_card`, `archive_card`, `archive_payment_method`, `prepare_statements`, `confirm_statement`, `set_statement_dates`, `ensure_statement`, `next_statement`, `previous_statement`, `first_due`, `redate_statements`, `check_can_date`, `check_active_person` | las mismas, en camelCase |
| Categorías, tope y avisos | (escritura directa) | `saveCategory`, `archiveCategory`, `setBudget`, `savePushToken` |

Las reglas de fecha ya existen en TypeScript (`src/domain/dateRule.ts`, `statement.ts`). Al irse su versión SQL, `shared-cases` deja de comparar dos implementaciones y sus casos quedan como pruebas de Jest de `src/domain`.

Las pruebas pgTAP de esas funciones se reescriben como pruebas de `api` (sección 9) **antes** de borrar la función. Los cinco hogares (`190_five_households`) se arman llamando a `api`.

## 8. Lo que deja de estar repetido en la app

| Hoy | Después |
|---|---|
| `exitBlockers` y `canDropRole` (`members.ts`) repiten controles de `deactivate_member` y `leave_household` | Se mudan a `src/domain`. La función los exige y la pantalla los usa para mostrar |
| `canManage` y `payersFor` repiten `check_can_date` | Igual: una sola regla en `src/domain` |
| `nextPeriod` repite `add_cycle` | Queda solo la de TypeScript, usada por `api` y por la previa |
| Vencimiento de invitaciones con el reloj del celular | La función devuelve el estado; la app no compara fechas |
| Archivar categoría con la hora del celular | La pone la función |
| Códigos `23505`, `23514`, `28000` en pantallas y `useSave` | Claves de error de `api` |
| `useRefetchOnNavigation` | Realtime (sección 6) |

## 9. Pruebas

| Qué | Con qué |
|---|---|
| Reglas puras de `src/domain` | Jest, como hoy. Cada regla con sus casos, incluidos los cinco hogares |
| Operaciones de `api` (permisos, todo o nada, versión, errores) | Pruebas que llaman a la función local con tokens de prueba, contra la base local reconstruida |
| Invariantes, RLS, permisos de `hogarly_api` y `authenticated`, privacidad | pgTAP, como hoy |
| Que la red de la base rechace | Una prueba por invariante que escribe saltando la regla de TypeScript |

Antes de subir, como hoy: base local desde cero y todas las pruebas. Se agrega publicar la función: `supabase functions deploy api`.

## 10. Riesgos

| Tema | Qué hacer |
|---|---|
| Latencia: un viaje más por guardado (~120 ms) | Aceptable para guardar. Las lecturas siguen directas. Medir de nuevo con gastos |
| Primera llamada lenta (hasta ~320 ms) | Medir en la prueba de la fase 3; si molesta, una llamada liviana al abrir la app |
| La función olvida un permiso dentro del hogar | Pruebas por permiso; la base igual cuida otros hogares y los privados |
| Una regla de `src/domain` usa algo que no existe en Deno o en React Native | `src/domain` sin dependencias, sin red y sin reloj implícito; una prueba de publicación lo importa |
| Contraseña de `hogarly_api` filtrada | Es grave: con ella se puede declarar cualquier identidad y actuar como cualquier usuario, aunque nunca saltear RLS. Nadie la ve (sección 4); si hay sospecha, se corre el script otra vez |
| Cola sin señal y versiones de la app viejas | La entrada de cada operación se valida; un cambio incompatible crea otra operación en vez de cambiar la existente |
| Tareas diarias (fijos automáticos, fase 3; avisos, fase 5) | No tienen a nadie como quien llama. Se resuelve en el plan de la fase 3; la preferencia es crear los fijos al leer o guardar, como los períodos, y dejar una tarea programada solo para los avisos |

## 11. Decisiones nuevas, aprobadas el 3 de diciembre

1. En la base queda solo lo que es invariante y, roto, sería un fracaso: límite del hogar, privacidad, sumas y signos, al menos un administrador, sin fechas futuras, quién cargó.
2. Los permisos dentro del hogar (quién administra qué) viven solo en TypeScript.
3. "Al menos un administrador" pasa a ser un disparador de la base.
4. Una función con `{ op, input }`, contrato compartido en `src/domain/api` y claves de error; la app no mira códigos de PostgreSQL.
5. Rol `hogarly_api` sin saltear RLS; `postgres` nunca. Su contraseña la genera un script y va directo a los secretos de la función, sin que nadie la vea.
6. `authenticated` queda solo con lectura: categorías, tope, datos del hogar y tokens de avisos también pasan por `api`.
7. "Hoy" lo decide siempre el servidor; el celular solo propone la fecha de un gasto nuevo.
8. La versión de lo que se guarda junto la sube un disparador de la base, una por grupo.
9. Realtime se envía desde la base con disparadores, al canal privado del hogar, sin datos.
10. Las pruebas pgTAP de las funciones que se van se reescriben como pruebas de `api` antes de borrarlas.

## 12. Orden en la fase 3

1. **Realtime** (sección 6). No depende de la D.
2. **Base de la D:** rol, permisos, función `api` con identidad, transacción, errores, contrato y pruebas; publicarla en el entorno de prueba.
3. **Pasar las áreas** de la sección 7, una por vez, con sus ediciones a la vez (sección 5) y las duplicaciones de la sección 8. Al terminar no queda ninguna función SQL de escritura.
4. Prueba en los celulares de lo que ya existía: tiene que funcionar igual que en la fase 2.
5. **Gastos**, cuotas, reintegros, fijos y cola sin señal, ya sobre la D.

El plan de la fase 3 detalla cada paso después de aprobar este ajuste.
