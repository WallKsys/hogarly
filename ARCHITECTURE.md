# Arquitectura de Hogarly

Una app Android para llevar los gastos de un hogar, con Supabase como backend. Lo que ordena el diseño:

- **Las reglas se escriben una vez, en TypeScript**, y las usan la app y el servidor.
- **La app lee la base y no la escribe.** Los permisos lo impiden, no solo la costumbre.
- **La base es la última defensa:** quién ve qué y qué no puede quedar inconsistente.
- **Sin sobreingeniería:** una capa existe si resuelve un problema que la app tiene hoy.

## Piezas

```mermaid
flowchart LR
  subgraph Celular
    App["App (Expo)"]
    Cola[("Caché y cola<br/>sin señal")]
    App <--> Cola
  end
  subgraph Supabase
    Api["Función api"]
    Borrar["Función delete-account"]
    Avisos["Función send-notifications"]
    DB[("PostgreSQL + RLS")]
    Cron["pg_cron"]
  end
  App -- "lee (RLS)" --> DB
  DB -- "cambió la tabla X (Realtime)" --> App
  App -- "escribe" --> Api
  App -- "borra la cuenta" --> Borrar
  Api --> DB
  Borrar --> DB
  Api -. "dispara" .-> Avisos
  Cron -. "cada hora" .-> Avisos
  Avisos --> DB
  Avisos -- "Expo Push" --> App
```

El ingreso es con Google a través de Supabase Auth.

## Capas

Cada capa importa solo de las de abajo. [architecture.test.ts](architecture.test.ts) lo comprueba en cada PR.

| Capa | Carpetas | Puede importar de |
|---|---|---|
| App | `app/` (rutas) | todo lo de abajo |
| Módulos | `src/features/` (entre ellos, libremente) | módulos, compartidas, contrato, dominio |
| Compartidas | `src/ui`, `src/lib`, `src/offline`, `src/i18n` | compartidas, contrato, dominio |
| Contrato | `src/contract` | contrato, dominio, `zod` |
| Dominio | `src/domain` | dominio |
| Servidor | `supabase/functions` | servidor, contrato, dominio, sus paquetes |

Las pantallas no llaman a la función `api` ni consultan la base: pasan por un módulo. El dominio no usa ningún paquete.

## El camino de una lectura

1. La pantalla pide los datos a su módulo (`src/features/<módulo>`), que usa TanStack Query.
2. El módulo consulta con el cliente de Supabase. Las políticas RLS deciden qué filas ve cada persona: su hogar, y de los gastos privados solo lo que le toca. Los saldos salen de funciones SQL (`my_balances`, `balance_breakdown`, `household_transfers`).
3. Lo necesario para cargar sin señal, y los saldos, se guardan en el celular (`src/offline/persist.ts`). Se borran al cerrar sesión.
4. Cuando algo cambia, un disparador avisa por un canal privado del hogar **solo el nombre de la tabla**, sin datos. La app relee las consultas que usan esa tabla (`TABLE_QUERIES` en `src/lib/realtime.ts`), con sus propios permisos.

Una prueba (`src/lib/queryKeys.test.ts`) exige que toda consulta esté en ese mapa: una que falte quedaría vieja en pantalla sin que nada avise.

## El camino de una escritura

1. El módulo llama a `callApi(operación, entrada)` (`src/lib/api.ts`).
2. La función `api` verifica el token y valida la entrada contra el contrato (`src/contract`) antes de abrir nada. Una app vieja que manda algo que ya no existe recibe `bad_input`.
3. La operación (`supabase/functions/api/ops`) corre en **una transacción**, con el rol `hogarly_api` y la identidad de quien llama: no saltea RLS.
4. Lee lo que hace falta, aplica las reglas de `src/domain` y escribe.
5. Responde el resultado o una clave de error de `src/domain/errors.ts`. Los códigos de PostgreSQL no llegan a la app.

**Reintentos y ediciones cruzadas.** El id de una compra, un reintegro, un fijo o un pago lo pone la app, así que reenviar no duplica. Las ediciones mandan la versión que se leyó; si otra persona cambió lo mismo, la respuesta es `stale`.

**Sin señal.** Solo las compras. Se guardan en una cola del celular (`src/offline`), se envían en orden al volver la señal, y las que el servidor rechaza quedan en "No enviados" sin frenar a las demás.

## Dónde vive cada regla

| Qué | Dónde | Por qué ahí |
|---|---|---|
| Fechas, períodos, cuotas, reparto, permisos, tope, transferencias | `src/domain` | La app y el servidor tienen que decidir lo mismo |
| Forma de cada operación | `src/contract` | Un solo lugar para lo que se manda y se recibe |
| Lo que necesita datos para decidir | `supabase/functions/api/ops` | Lee en la transacción y delega la decisión al dominio |
| Saldos | Funciones SQL | Suman toda la historia, incluidas filas que quien mira no puede leer |
| Privacidad y límite del hogar | Políticas RLS | Valen aunque el código de arriba tenga un error |
| Invariantes | Restricciones y disparadores | Ninguna escritura puede dejarlos rotos |

## Qué garantiza la base

- El reparto de cada gasto suma exactamente su monto, y ninguna parte tiene el signo contrario.
- El fondo común no consume.
- La app tiene permiso de lectura y nada más. `hogarly_api` puede escribir una lista cerrada de columnas.
- Las pruebas pgTAP (`supabase/tests`) comparan permisos, políticas y funciones contra esas listas: un permiso nuevo hace fallar la prueba hasta que se suma a propósito.

Los montos son enteros en la unidad mínima de cada moneda, y las monedas no se convierten entre sí.

## Decisiones

**Lectura directa, escritura por una función.** RLS ya resuelve quién ve qué, así que pasar las lecturas por el servidor sumaría código sin sumar control. Las escrituras tienen reglas que cruzan varias filas, y repartidas entre la app y SQL habría que mantenerlas dos veces.

**Una sola función `api`.** Las operaciones comparten autenticación, transacción, validación y errores. Aparte quedan las que usan otras credenciales: `delete-account` necesita borrar el usuario de Auth, y `send-notifications` la llaman el servidor y una tarea programada, no una persona.

**Sin repositorios ni puertos.** No se busca cambiar de base: las operaciones escriben SQL dentro de su transacción. Una capa de repositorios reescribiría unas cuarenta operaciones sin que cambie nada para quien usa la app.

**Una prueba propia para las capas.** Hace lo que se necesita sin sumar dependencias que cambien la huella nativa, de la que dependen las actualizaciones a distancia.

El detalle está en el [diseño general](docs/superpowers/specs/2026-12-02-hogarly-design.md) y en el de [fronteras](docs/superpowers/specs/2026-12-13-hogarly-fronteras-design.md).
