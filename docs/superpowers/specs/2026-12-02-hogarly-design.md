# Hogarly: diseño

Fecha: 2 de diciembre de 2026 · Estado: **aprobado el 2 de diciembre de 2026**. Después se decidieron la invitación sin enlace, la salida de un miembro y quién administra los medios (secciones 5.1 y 5.5). El 3 de diciembre se aprobó que las reglas vivan en TypeScript (opción D): el detalle y sus decisiones están en el [ajuste](2026-12-03-hogarly-ajuste-d.md), y este documento ya lo incorpora

Esquema: [2026-12-02-hogarly-schema.sql](2026-12-02-hogarly-schema.sql)

Cómo leerlo: **[D]** es una decisión tuya. **[P]** es una propuesta que te mostré y no objetaste. **[N]** es una decisión nueva mía, que todavía no viste. Lo [N] está resumido en la sección 14.

## 1. Intención

Hoy el hogar lleva sus gastos en una planilla manual. La información llega tarde, depende de una persona y no deja ver dónde están parados. Hogarly busca **orden, previsibilidad y practicidad al cargar** [D], y debe servir a **cualquier hogar con su propio flujo**, no solo al de quienes la crean [D].

**Objetivos**
- Cargar un gasto común en pocos toques y desde cualquier celular Android del hogar (iPhone, más adelante).
- Ver lo gastado, lo comprometido y lo que queda del tope.
- Saber quién le debe a quién y por qué.
- Que todo se configure por hogar.

**Fuera del MVP**
- Importar resúmenes [D]. Ingresos y disponible; saldos bancarios quedan descartados [D].
- Publicar en las tiendas: primero versión de prueba [D].
- **Apple por ahora** [D]: ni ingreso con Apple ni versión para iPhone, para no pagar la cuenta de desarrollador (US$99 por año). Se entra con Google, obligatorio (sección 5.1).
- Cuentas propias de la app: no hay usuario y contraseña ni código por email [D].
- Que un mismo usuario esté en varios hogares [D]. Se verá si la app crece y hace falta.
- Elegir la privacidad en cada gasto [P]. **La privacidad por persona sí está en el MVP** [D] (sección 5.2).
- Cálculo de horas de personal y millas [P]. Más de una moneda por hogar [N].

**Sería un fracaso aunque funcione**
- Que siga siendo carga atrasada, solo que en el celular.
- Que un hogar distinto necesite código propio.
- Que alguien vea gastos privados ajenos, o los deduzca de un total.

## 2. Restricciones

- Expo (managed, Expo Router, TypeScript estricto) y Supabase [D].
- **Primero Android** [D]. El proyecto sigue siendo multiplataforma: no se usa nada exclusivo de Android, para sumar iPhone sin rehacerlo.
- El push remoto y el ingreso nativo con Google necesitan un development build; Expo Go no alcanza.
- Al sumar iPhone: cuenta paga de Apple, ingreso con Apple u otra opción equivalente si va al App Store, y revisar las invitaciones, porque Apple permite ocultar el email.
- Ningún porcentaje, medio, categoría o fecha escrito en el código. Los valores iniciales son datos editables.
- El repo es una plantilla Java sin commits. La fase 1 reemplaza `src/Main.java` y `hogarly.iml` [P]; la carpeta `.idea/` no se toca.

## 3. Alternativas

| Dónde viven las reglas | A favor | En contra |
|---|---|---|
| A. En PostgreSQL (elegida al principio, usada en las fases 1 y 2) | Una sola verdad; privacidad y dinero donde están los datos; todo o nada | SQL difícil de probar y de cambiar; reglas repetidas en la app |
| B. Funciones en TypeScript | Un solo lenguaje | Una pieza más; igual necesita SQL para guardar todo junto; acceso controlado en dos lugares |
| C. En el celular | Más rápido de empezar | Versiones que calculan distinto; en privado faltan datos para sumar |
| **D. En TypeScript compartido, con una sola Edge Function que escribe (elegida el 3 de diciembre) [D]** | Cada regla se escribe una vez y la usan la app y la función; la base sigue cuidando integridad, privacidad y todo o nada | Un viaje más por guardado (~120 ms); dos piezas que publicar |

La D reemplaza a la A porque en las fases 1 y 2 las reglas quedaron repetidas en SQL y en la app. Una prueba en el proyecto remoto confirmó que funciona (sección 1 del [ajuste](2026-12-03-hogarly-ajuste-d.md)).

También se descartaron un backend propio (otro servidor que mantener), Firebase (saldos y privacidad son relaciones) y un motor sin conexión completo (la decisión fue solo cargar sin señal).

## 4. Arquitectura

```
Celular (Expo)                              Supabase
┌──────────────────────┐   lectura         ┌──────────────────────────────────┐
│ Pantallas            │───────────────────▶ Tablas + RLS + restricciones     │
│ Caché local          │                   │ Consultas de saldos (SQL)        │
│ Cola de gastos nuevos│   POST {op,input} │ Edge Function `api`: toda        │
│ src/domain (mostrar  │───────────────────▶ escritura, con src/domain,       │
│ y previa)            │                   │ como quien llama (hogarly_api)   │
│                      │◀──────────────────│ Realtime: "cambió tal tabla"     │
└──────────────────────┘                   │ Edge Functions: push y borrar    │
                                           │ cuenta                           │
                                           └──────────────────────────────────┘
```

- **Reglas:** se escriben una vez, en TypeScript, en `src/domain`. Las usan la app (para mostrar y para la previa) y la función `api` [D]. Qué queda en cada lado está en la sección 2 del [ajuste](2026-12-03-hogarly-ajuste-d.md).
- **Lectura:** directa, filtrada por RLS.
- **Escritura:** toda por `api`, sin excepciones [D]. Los usuarios solo leen de la base; nadie puede insertar una fila a mano ni decir que la cargó otro.
- **La base** guarda los invariantes que, rotos, serían un fracaso (límite del hogar, privacidad, sumas y signos, al menos un administrador, sin fechas futuras, quién cargó) y rechaza lo imposible aunque la función se equivoque [D].
- **Permisos dentro del hogar** (quién administra qué): solo en `src/domain` [D].
- **Realtime:** solo señal para volver a consultar. Lo envía la base, al canal privado del hogar, con el nombre de la tabla y sin datos [D]. Es la primera tarea de la fase 3: con él se relee solo lo que cambió, y deja de releerse todo lo abierto al cambiar de pantalla [D].
- **Ediciones a la vez** [D]: los campos sueltos (como el perfil) mandan solo lo que cambió. Lo que se guarda junto (reparto, un medio, un gasto) manda también la versión que se abrió; si otro guardó en el medio, `api` lo rechaza y la app avisa "Alguien lo cambió mientras lo editabas" y muestra lo nuevo. La versión la sube la base, una por grupo [D]. Se aplica a todas las pantallas en la fase 3.
- **Lecturas que crean filas** (el período de hoy, los próximos resúmenes) son operaciones de `api`. Bloquean el hogar solo si falta algo; lo que ya existe se lee sin esperar [N].
- **Una edición cambia exactamente su fila:** si no cambió ninguna, ya no existe o ya no se puede tocar, y no se da por guardada [N].
- **"Hoy" lo decide el servidor**, con la zona del hogar. El celular solo propone la fecha de un gasto nuevo [D].
- **Errores:** `api` responde con claves propias (`no_permission`, `stale`, `already_exists`…), con sus textos en `src/i18n`. La app nunca mira un código de PostgreSQL [D].
- **Sin cálculo duplicado:** reparto, cuotas y fechas existen solo en TypeScript. La previa sin señal y `api` usan el mismo código.

### 4.1 Migraciones y entornos [N]

- **Migraciones con la CLI de Supabase**, no Flyway: archivos SQL numerados en `supabase/migrations/`, en git, con su historial en la base. La misma herramienta levanta la base local, corre las pruebas y genera los tipos de TypeScript. Flyway sumaría Java y un segundo historial que Supabase no conoce.
- Una migración aplicada en un entorno remoto **no se edita**: se corrige con otra. Las funciones se cambian con `create or replace` en una migración nueva.
- El esquema de este diseño es la primera migración; las funciones entran en las de cada fase.
- **Entornos:** local (Docker) y un proyecto remoto para la prueba real. Producción aparte recién al publicar.
- Antes de subir: reconstruir la base local desde cero y pasar todas las pruebas. Se sube a mano con la CLI; automatizarlo queda para después. Nunca se cambia el esquema desde el panel web.

## 5. Modelo de dominio

### 5.1 Usuarios y miembros
- **Usuario** inicia sesión; **miembro** participa del reparto. Crear un hogar y cargar exige usuario registrado [D].
- **Miembro sin conexión:** nunca entra. Cualquier registrado carga por él [D]; su **responsable** confirma los pagos que recibe [P].
- Se guarda siempre quién cargó, editó o borró. Lo completa el servidor [P].
- **Sin sesión no se ve ni se carga nada**, y la base lo exige, no solo las pantallas [D].
- **Ingreso:** solo con Google [D]. La app no guarda contraseñas.
- **Invitación:** para un email de Google concreto, de un uso, con vencimiento a los 7 días y anulable [P]. Puede reclamar un perfil sin conexión y conserva su historial. **Sin enlace:** quien entra con ese email ve la invitación en la app [D].
- **Roles:** administrador y miembro. **Puede haber varios administradores** [P], con los mismos permisos, y siempre queda al menos uno. Quien crea el hogar es el primero; cualquier administrador puede dar o quitar el rol, pero no al último [N]. Cada uno edita lo que cargó; el administrador, también lo común y lo de miembros sin usuario, siempre que pueda verlo [P].
- Un registrado puede cargar un gasto que pagó otro registrado; queda el autor a la vista [N].
- **Salida:** el miembro se desactiva y pierde el acceso en el momento. Antes hay que reasignar a quienes tenía a cargo y dejar un administrador. La app no resuelve disputas.
  - **Saldo:** para salir por su cuenta, sus saldos tienen que estar en cero y sin pagos por confirmar [D].
  - **Deuda que no se va a cobrar:** el acreedor la marca como pagada (un pago recibido, que nace confirmado) o la anula borrando el gasto [D]. No hay un estado especial.
  - **Si el otro no confirma:** un administrador ajeno a esa deuda puede sacarlo con el saldo pendiente [D]; si no hay, sale con un aviso [P]. El saldo queda y un administrador pasa a ser responsable solo de sus pagos, sin ver sus privados [N].
  - **Cuotas futuras:** las de sus tarjetas o cuentas se van con él y no generan deuda. Las que están en la tarjeta de otro quedan ahí: la parte del que se fue pasa a quien paga, y los que quedan pueden dividirla editando el gasto [D].
  - **Único administrador:** si quedan otros registrados, antes de salir elige a quién o quiénes les deja el rol; si hay uno solo, ya viene elegido. No tienen que aceptar y lo ven al abrir la app. Al borrar la cuenta sin elegir, pasa al registrado más antiguo [D].
  - **Único registrado:** al salir se borra el hogar con todos sus datos, tras escribir su nombre para confirmar [D].
  - **Recursos:** se listan sus tarjetas y las cuentas que paga y, al confirmar, se archivan [D]. Se avisa si otra persona usa una de esas cuentas [N].
- **Borrar cuenta:** el miembro queda como "ex miembro"; los gastos que solo lo involucran a él se borran [N]. Si era el único registrado, se borra el hogar [N].
- **Fondo común:** es un miembro especial, opcional, con responsable que confirma los aportes [P].

### 5.2 Privacidad
- Cada persona decide si sus gastos personales son abiertos o privados; el hogar fija el valor inicial [D].
- Lo común lo ven todos. Decide a quien corresponde el gasto, no quien lo paga. Si corresponde a varios, es privado si alguno lo es [P].
- Un privado lo ven quien lo cargó, quien lo pagó (o su responsable) y a quien corresponde.
- La visibilidad se guarda al cargar. Si al editar cambian los participantes, se recalcula [N].
- **Saldos:** si todos son abiertos **y no queda ningún gasto privado guardado**, se muestra la menor cantidad de transferencias. Si no, cada uno ve solo sus deudas de a pares. La segunda condición es [N]: evita exponer privados viejos cuando alguien pasa a abierto.

### 5.3 Reparto
- Alcance de cada gasto: **común**, **algunas personas** o **personal**.
- El medio propone el reparto: regla del hogar, de una persona (fija o "quien la usa") o preguntar. Siempre se puede cambiar [D].
- "Quien la usa" es quien tiene la tarjeta; si el medio no tiene tarjetas, quien carga.
- El reparto del hogar es de una de dos formas:
  - **Partes iguales:** sin números; cada miembro participa o no, y participa al menos uno. Para tres personas es exacto, sin 33,33.
  - **Porcentajes:** los de los miembros activos **suman exactamente 100**, con hasta dos decimales [D]. La pantalla muestra cuánto falta o sobra y no deja guardar; la base también lo rechaza.
- Quien se suma a un hogar con porcentajes entra con 0 % hasta que el administrador reparte. En partes iguales, quien se suma participa, salvo que se indique lo contrario [N].
- **Quien sale deja su parte a los que quedan, en el mismo paso** [D]:
  - Se reparte en proporción a lo que ya tiene cada uno. Si nadie más tenía parte, se divide en partes iguales entre las personas que quedan (el fondo no tiene parte). Con porcentajes, en centésimas: lo que sobra va a quien tenga mayor resto; si empatan, por orden de id.
  - En partes iguales no cambia nada, salvo que quien sale fuera el único que participaba: entonces participan todos los que quedan.
  - Al confirmar la salida se ve cómo queda el reparto. Un administrador (el que saca a alguien, o el que se va) puede cambiar los números antes de confirmar; tienen que sumar 100. Los demás lo ven y salen con el reparto proporcional, que después un administrador ajusta en Reparto.
  - La salida y el reparto nuevo se guardan juntos: si algo falla, no cambia nada. Si alguien cambió el reparto mientras se confirmaba, se avisa como en cualquier edición a la vez.
- Un gasto puntual usa las mismas dos formas, entre las personas elegidas, y también debe sumar 100. Un fijo sigue la regla vigente del hogar, salvo que tenga reparto propio.
- **El reparto se guarda en montos al cargar.** Cambiar el reparto del hogar no toca lo anterior [P].
- Redondeo: los centavos sobrantes van a quien tenga mayor resto; si empatan, por orden de id [N].

### 5.4 Períodos
- El hogar define el inicio con una regla de fecha: día del mes o día de una semana del mes. Lo elige quien lo crea [D].
- Semana 1 = días 1 a 7; 2 = 8 a 14; 3 = 15 a 21; 4 = 22 a 28; última = últimos 7 días [D].
- Cambiar la regla no toca el período en curso. El siguiente dura entre 15 y 49 días para empalmar [N]. Los futuros que ya existan por cuotas se vuelven a fechar, sin cambiar su orden.
- Los períodos se crean **al guardar**, hacia adelante (cuotas) y hacia atrás (gastos viejos), sin depender de una tarea programada. Los crea `api`: por fecha para el gasto o la primera cuota, y por orden para las demás. La cuota k usa el orden del primer período + k, no la fecha + k meses: con inicio móvil, por fecha se puede saltear un período. Para crearlos se bloquea el hogar, así dos celulares no crean el mismo.

### 5.5 Tarjetas y resúmenes
- **Cuenta** (quién paga, cierre, vencimiento) y **tarjeta** (quién la usa) son cosas separadas y opcionales [P].
- Cierre y vencimiento llevan cada uno su regla: día del mes, día de semana o a mano [P]. El vencimiento es el primero posterior al cierre.
- Cada miembro crea, edita y archiva los medios que paga él o alguien a su cargo (un fondo o alguien sin la app), con sus tarjetas; un administrador, todos [D]. El efectivo, sin pagador, es de los administradores [D]. Nadie que no administre puede poner a pagar a otro. Las fechas son estimadas hasta que las confirma o corrige el titular, su responsable o un administrador [D].
- Con fechas "a mano", las que todavía no se cargaron se estiman un mes después de la anterior [N].
- **Un resumen por cuenta y por período.** Se elige en qué período cae el primero y los demás siguen en orden [P].
- Un consumo entra en el primer resumen que cierra ese día o después. Corregir un cierre mueve solo los consumos entre la fecha vieja y la nueva, con sus cuotas. "Mover al próximo resumen" corrige un caso puntual [P].
- El hogar elige contar por fecha de compra, cierre o vencimiento. Los dos últimos solo cambian el período sugerido al configurar la cuenta. Cambiarlo rige para gastos nuevos.

### 5.6 Gastos, cuotas y reintegros
- **No hay fechas futuras** en gastos, reintegros ni pagos; lo valida la base con la zona horaria del hogar [D]. Cargar en un período pasado avisa que cambian sus totales.
- **Cuotas:** monto total o por cuota; la diferencia de centavos va a la última. Se puede empezar por la mitad. Las cuotas las proyecta la app [D].
- Editar o borrar: esta, siguientes (incluye la actual) o todas.
- **Reintegro:** categoría siempre; gasto original opcional [D]. Vinculado, copia categoría, reparto y visibilidad. Se asocia a la compra completa, cuenta en el período en que se acredita y, si la suma supera el original, avisa sin bloquear.
- Borrar es lógico: queda quién y cuándo. Si la compra tiene reintegros, la app los muestra y pregunta si borrarlos también [N].
- Los **porcentajes** son siempre positivos y suman 100. Lo que se guarda en cada gasto son las **partes en plata** que resultan: en un gasto son todas positivas y suman el total; en un reintegro son todas negativas, porque el reintegro se guarda en negativo. La base rechaza mezclar signos (en un gasto de $1.000, partes de $1.500 y −$500).

### 5.7 Fijos
- Cada fijo tiene monto estimado, regla de fecha y reparto. Genera uno por período.
- Estimado: se ve como comprometido y no suma a la deuda. Se confirma a mano o solo, cuando llega su día [P].
- Se puede saltear un período. Al confirmar se elige si cambia la estimación futura.

### 5.8 Saldos y pagos
- **Saldo vivo, sin cierre** [D]: saldo anterior + gastos del período − pagos confirmados. No cuentan cuotas futuras, fijos sin confirmar ni compras cuyo resumen cae en un período que todavía no empezó.
- La pantalla lo llama **"Saldo exigible al período actual"**. Si un gasto cuenta más adelante, al guardarlo la app dice en qué período ("Cuenta en 25 dic – 24 ene").
- Fórmula: por cada gasto, quien tiene parte le debe esa parte a quien pagó. Los reintegros usan el mismo cálculo con signo negativo.
- **El receptor confirma** y recién ahí baja la deuda [D]. El pago salda la deuda entre dos, no gastos puntuales [D].

```
               cancela el pagador ──▶ cancelado
por confirmar ─ confirma el receptor ─▶ confirmado ─ deshace el receptor ─▶ por confirmar
               └ rechaza, con nota ──▶ rechazado
```

- Si lo carga el receptor, nace confirmado. Mientras está pendiente, el pagador puede editarlo.
- Si el responsable es quien paga, confirma otro registrado; si no hay, él mismo, y queda marcado [P].
- Apagar "Dividir gastos y saldos" oculta Saldos y repartos. Los datos se siguen guardando, así que se puede volver a prender [N].

### 5.9 Tope y avisos
- Un tope común por período, con umbrales editables (75, 90 y 100 de inicio).
- Los avisos y el color de la barra usan **lo gastado**, no lo comprometido [N]. Cada umbral avisa una vez por período a todos los registrados activos que no los hayan apagado.

## 6. Los cinco hogares de prueba

| Hogar | Configuración | Qué prueba |
|---|---|---|
| Pareja con tarjetas y adicionales | Una cuenta con regla del hogar, otra "de quien la usa" | Titular que paga consumos de otro |
| Pareja según ingresos | Porcentajes 65/35 | Redondeo, suma 100 y cambio de reparto |
| Tres roommates | Uno privado, varios pagadores | Privacidad y deudas de a pares |
| Familia con cuenta conjunta | Fondo común como pagador, un hijo sin conexión | Aportes y responsable |
| Una persona | Un miembro, saldos apagados | Que nada exija dividir |

Si alguno exige código propio, el diseño falló. Son casos de prueba automáticos desde la fase 3.

## 7. Pantallas

Regla general: **las pastillas se eligen ahí mismo; lo que tiene flecha abre algo** [D]. Los bocetos aprobados están en `.superpowers/brainstorm/` (fuera de git); acá va lo necesario para construirlas.

Navegación: Inicio · Gastos · **+** · Saldos · Análisis. Configuración se abre desde Inicio.

- **Crear hogar:** 1) nombre y moneda; 2) inicio del período; 3) miembros y reparto. Trae categorías de ejemplo y el medio Efectivo.
- **Inicio [D]:** gasto común (gastado, fijos sin confirmar, lo que queda del tope), tu saldo exigible, lo común ya cargado para los próximos tres períodos (cuotas y compras de un pago que caen ahí [N]), últimos movimientos. Si hay, tarjetas para confirmar un pago o la fecha de un resumen.
- **Carga [D]:** monto, concepto, medio y categoría en pastillas; filas Fecha, Cuotas, Pagó y Reparto ya completas; Guardar. Monto más dos toques si el medio es el último usado. "Preguntar" deja Guardar apagado hasta elegir reparto.
  - Categorías: hasta cinco frecuentes por persona, recalculadas una vez por período; "Todas" abre buscador sin distinguir acentos ni mayúsculas. Un concepto repetido propone su última categoría.
  - Cuotas: cantidad, total o por cuota, en cuál empieza y vista previa. La fila no aparece si el medio no las permite.
- **Gastos:** Movimientos y Fijos. El detalle muestra autor, reparto y cuotas.
- **Saldos [D]:** una tarjeta por persona con el saldo renglón por renglón, pagos y "Registrar un pago".
- **Análisis:** barras por categoría (5 y "más") y últimos seis períodos contra el tope actual. "Común" o "Mis gastos", que suma mi parte de lo personal y de "algunas personas" [N].
- **Configuración:** tu perfil (nombre, privacidad, avisos, cuenta) y el hogar (período, conteo de tarjetas, tope, miembros, medios, categorías, invitaciones).

El estilo final (color, tipografía) queda para la construcción: limpio, minimalista, modo claro y oscuro. Textos en español, reunidos en un solo lugar [N].

## 8. Sin señal

- Solo gastos nuevos, incluidas las cuotas [D]. El resto necesita conexión, también los reintegros (decisión del 2026-12-12: vincular un reintegro a su compra necesita leer lo ya cargado).
- El celular genera el id de la compra: reenviar no duplica.
- Se envía la intención (común, porcentajes, persona), no los montos repartidos; `api` calcula con las reglas de `src/domain`. La fecha elegida se conserva.
- Se envían en orden. Si la base rechaza uno (por ejemplo, ya no sos miembro), queda en "No enviados" con el motivo, para corregir o descartar, y no frena a los demás.
- Se aceptan medios, categorías o tarjetas archivados mientras tanto.
- Cerrar sesión con gastos sin enviar pide confirmación y después borra los datos locales.

## 9. Datos

El SQL es completo para tablas, relaciones, índices, RLS, reglas de fecha y saldo de a pares. Correspondencia con tu especificación:

| Especificación | Esquema | Cambio |
|---|---|---|
| `households`, `household_members` | igual | + responsable, fondo, visibilidad; `default_split_weight` → `split_basis` + `split_weight` |
| `payment_methods` | + `payment_cards`, `card_statements` | `owner_member_id` se separa en quién paga y quién usa |
| `billing_cycles` | igual | regla de fecha en vez de `cycle_start_day` |
| `transactions` | + `purchases`, `transaction_shares` | `installment_group_id` → `purchase_id`; `split_override` → reparto guardado |
| recurrentes | `recurring_*` | tablas propias |
| `budget_configs` | igual | |
| compensaciones | `settlement_payments` | pagos con confirmación |

- Los montos son **enteros en centavos** (o la unidad mínima de la moneda), para que nunca se pierda uno [N]. La moneda no cambia después de crear el hogar [N].
- Las relaciones incluyen `household_id`: la base no permite mezclar dos hogares.

**Comprobado:** el script se ejecutó en PostgreSQL 16 con una imitación de Supabase y pasó 65 controles (fechas, períodos, integridad, reparto, saldo del boceto, privacidad, permisos, salida de un miembro, borrado). **No** se ejecutó todavía en un Supabase real; es el primer paso de la fase 1.

## 10. Operaciones de `api` y consultas de la base

**Operaciones de `api`** [D]. Todas verifican sesión y pertenencia, validan su entrada contra el contrato de `src/domain/api` y escriben en una sola transacción, como quien llama. En las fases 1 y 2 eran funciones SQL; pasan a `api` al comienzo de la fase 3, antes de los gastos (sección 7 del [ajuste](2026-12-03-hogarly-ajuste-d.md)).

| Área | Operaciones |
|---|---|
| Hogar | `createHousehold`, `updateHousehold`, `setPeriodRule`, `currentPeriod`, `setMyProfile`, `setHouseholdSplit` |
| Miembros | `addUnconnectedMember`, `updateMember`, `deactivateMember`, `enableFund`, `leaveHousehold` |
| Invitaciones | `createInvitation`, `revokeInvitation`, `previewInvitation`, `acceptInvitation` |
| Medios | `savePaymentMethod`, `saveCard`, `archivePaymentMethod`, `archiveCard`, `prepareStatements`, `confirmStatement`, `setStatementDates` |
| Categorías, tope y avisos | `saveCategory`, `archiveCategory`, `setBudget`, `savePushToken` |
| Gastos | `createPurchase`, `updatePurchase`, `deletePurchase` (esta/siguientes/todas), `moveToNextStatement` |
| Fijos | `saveRecurring`, `confirmOccurrence`, `skipOccurrence` |
| Pagos | `registerPayment`, `updatePayment`, `cancelPayment`, `confirmPayment`, `rejectPayment`, `undoConfirmation` |

`createPurchase` crea los períodos y resúmenes que falten, con el hogar bloqueado solo si falta alguno.

**Consultas de la base** [D]: quedan en SQL las que suman datos que quien llama no ve, y solo suman montos ya guardados: `my_balances` (ya existe), `balance_breakdown`, `household_transfers`, `cycle_summary`, `category_totals`, `cycle_totals`.

**Tareas diarias** (fijos automáticos, fase 3; avisos, fase 5): no tienen a nadie como quien llama. Se resuelven en el plan de la fase 3; la preferencia es crear los fijos al leer o guardar, como los períodos, y dejar una tarea programada solo para los avisos. Edge Functions aparte: enviar avisos y borrar cuenta.

## 11. Estructura de carpetas

```
hogarly/
├─ app/                         Rutas (Expo Router), sin lógica
│  ├─ (auth)/                   ingreso con Google
│  ├─ (onboarding)/             crear hogar
│  ├─ (tabs)/                   inicio, gastos, saldos, análisis
│  ├─ carga/                    nuevo gasto y sus hojas
│  ├─ configuracion/
├─ src/
│  ├─ features/                 una carpeta por área: auth, household, members,
│  │                            payment-methods, expenses, recurring, balances,
│  │                            analytics, notifications
│  │                            (cada una: api, hooks, components)
│  ├─ domain/                   reglas puras, sin red ni base: dinero, reparto,
│  │  │                         cuotas, fechas, permisos, errores
│  │  └─ api/                   contrato de cada operación (entrada y salida)
│  ├─ offline/                  cola y caché
│  ├─ lib/                      cliente Supabase y de `api`, tipos generados
│  ├─ ui/                       componentes y tema
│  └─ i18n/                     textos, incluidos los de cada clave de error
├─ supabase/
│  ├─ migrations/
│  ├─ functions/                api (importa src/domain), send-notifications,
│  │                            delete-account
│  ├─ tests/                    pruebas SQL (pgTAP): invariantes, RLS, permisos
│  └─ seed.sql                  los cinco hogares
├─ shared-cases/                casos JSON de las reglas, probados con Jest
└─ docs/
```

Librerías propuestas [N]: TanStack Query (caché), expo-sqlite (cola), `react-native-gifted-charts` (barras), pgTAP y Jest (pruebas).

## 12. Fases

Cada fase termina usable y con pruebas. No se pasa a la siguiente con fallas.

| Fase | Incluye | Listo cuando |
|---|---|---|
| **1. Base** | Proyecto Expo, Supabase local, migración, pruebas de RLS, ingreso con Google, crear hogar | Dos usuarios de hogares distintos entran y no se ven |
| **2. Configuración** | Miembros, invitaciones, fondo, medios, tarjetas, resúmenes, categorías, período | Los cinco hogares se arman desde la app |
| **3. Gastos** | Primero Realtime y pasar todo lo existente a la D (rol `hogarly_api`, función `api`, ediciones a la vez); después carga, cuotas, reintegros, fijos, cola sin señal | Lo de la fase 2 funciona igual sin funciones SQL de escritura, y un gasto en modo avión llega una sola vez |
| **4. Saldos y gráficos** | Saldos, pagos con confirmación, Inicio completo, Análisis | Los cinco hogares dan el saldo esperado |
| **5. Avisos y prueba real** | Push de tope, pagos y resúmenes; borrar cuenta; build Android instalable | La usan ustedes en sus celulares Android |

Después: dos meses de uso real, importación de resúmenes, ingresos y tiendas.

## 13. Riesgos y qué verificar

| Tema | Qué hacer |
|---|---|
| Versiones: hoy npm publica Expo 58.1.0 y la CLI de Supabase 3.5.0; tu Node es 26.13.1 | Fase 1: confirmar que Expo admite ese Node |
| Ingreso con Google | Fase 1: configurarlo en Google y Supabase, y confirmar que no tiene costo |
| Plan gratuito de Supabase (pausas, pg_cron, límites) | Fase 1: confirmar antes de la prueba real |
| Cómo cuenta la semana cada banco | Comparar con un resumen de enero |
| iPhone y cuenta paga de Apple | Cuando se decida sumarlo; leer entonces la regla 4.8 vigente del App Store |
| RLS de `purchases` y `transaction_shares` evalúa una función por fila | Alcanza para un hogar; medir antes de hacer consultas de varios años juntos |
| La función olvida un permiso dentro del hogar | Pruebas de `api` por permiso; la base igual cuida otros hogares y los privados |
| Un viaje más por guardado (~120 ms; la primera llamada, hasta ~320 ms) | Medir en la prueba de la fase 3 |
| Contraseña de `hogarly_api` filtrada | La genera un script y va directo a los secretos de la función, sin que nadie la vea; distinta por entorno |
| Una regla de `src/domain` no corre en Deno o en React Native | `src/domain` sin dependencias, red ni reloj implícito; una prueba de publicación lo importa |

## 14. Decisiones mías para que revises [N]

1. Los avisos y el color del tope usan lo gastado, no lo comprometido.
2. "Mis gastos" no incluye tu parte de lo común.
3. Cualquier registrado puede cargar un gasto que pagó otro registrado.
4. Las transferencias simplificadas exigen que no quede ningún gasto privado guardado.
5. Al salir un miembro, un administrador confirma sus pagos sin ver sus privados.
6. Al borrar la cuenta se borran los gastos que solo involucran a esa persona; si era el único registrado, se borra el hogar.
7. Si al editar cambian los participantes, se recalcula la visibilidad.
8. El período de empalme dura entre 15 y 49 días.
9. Una moneda por hogar, fija, con montos en centavos enteros.
10. Apagar saldos oculta, no borra.
11. Los centavos sobrantes de un reparto van al mayor resto.
12. Textos en español y librerías de la sección 11.
13. Con fechas de resumen "a mano", lo no cargado se estima un mes después del anterior.
14. Cualquier administrador puede dar o quitar el rol a otro, salvo al último.
15. Quien se suma entra con 0 % si hay porcentajes, o participando si son partes iguales.
16. Inicio muestra también las compras de un pago que cuentan más adelante.
17. Al borrar una compra con reintegros, la app pregunta si borrarlos.
18. Migraciones con la CLI de Supabase y dos entornos: local y prueba.

## 15. Queda a criterio de quien construye

Estilo visual, nombres internos, división en componentes, mensajes, íconos, categorías de ejemplo, y el detalle de las funciones mientras cumplan este documento.
