# Hogarly

[![Pruebas](https://github.com/WallKsys/hogarly/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/WallKsys/hogarly/actions/workflows/check.yml)

App para llevar los gastos de un hogar: cuánto se gastó, cuánto está comprometido y quién le debe a quién.

Busca **orden, previsibilidad y practicidad al cargar**, y se adapta a cualquier hogar: miembros, repartos, medios de pago, períodos, categorías, monedas y tope son configuración, no código.

> **Versión 1.0.0:** MVP completo (fases 1 a 5). Permite entrar con Google, crear y configurar un hogar, cargar compras (en efectivo, tarjeta, cuotas y varias monedas), reintegros y fijos —incluso sin señal para compras—, buscar y paginar movimientos, ver el avance contra el tope en Inicio, consultar saldos y registrar pagos con confirmación, analizar gastos por categoría y período, recibir avisos push, elegir tema claro/oscuro y borrar la cuenta. Trae una guía inicial de una sola vez, ayuda en cada pantalla y pantallas de error para cuando algo falla.

## Contenido

- [Capturas](#capturas)
- [Fases](#fases)
- [Tecnología](#tecnología)
- [Arquitectura](#arquitectura)
- [Puesta en marcha](#puesta-en-marcha)
- [Comandos](#comandos)
- [Pruebas](#pruebas)
- [Base de datos y migraciones](#base-de-datos-y-migraciones)
- [Compilar y actualizar para Android](#compilar-y-actualizar-para-android)
- [Estructura](#estructura)
- [Seguridad y privacidad](#seguridad-y-privacidad)
- [Documentación](#documentación)

## Capturas

Tomadas de la app en un celular. Los nombres, los locales y los montos están cambiados.

<table><tr><td align="center" valign="top"><img src="docs/img/inicio.png" width="170" alt="Inicio"><br><sub>Inicio</sub></td><td align="center" valign="top"><img src="docs/img/cargar.png" width="170" alt="Cargar un gasto"><br><sub>Cargar un gasto</sub></td><td align="center" valign="top"><img src="docs/img/gastos.png" width="170" alt="Gastos"><br><sub>Gastos</sub></td><td align="center" valign="top"><img src="docs/img/saldos.png" width="170" alt="Saldos"><br><sub>Saldos</sub></td><td align="center" valign="top"><img src="docs/img/analisis.png" width="170" alt="Análisis"><br><sub>Análisis</sub></td></tr></table>

### Configuración

<table><tr><td align="center" valign="top"><img src="docs/img/configuracion.png" width="170" alt="Todo lo configurable"><br><sub>Todo lo configurable</sub></td><td align="center" valign="top"><img src="docs/img/perfil.png" width="170" alt="Mi perfil"><br><sub>Mi perfil</sub></td><td align="center" valign="top"><img src="docs/img/miembros.png" width="170" alt="Miembros"><br><sub>Miembros</sub></td><td align="center" valign="top"><img src="docs/img/reparto.png" width="170" alt="Reparto"><br><sub>Reparto</sub></td><td align="center" valign="top"><img src="docs/img/invitaciones.png" width="170" alt="Invitaciones"><br><sub>Invitaciones</sub></td></tr></table>
<table><tr><td align="center" valign="top"><img src="docs/img/periodo.png" width="170" alt="Período"><br><sub>Período</sub></td><td align="center" valign="top"><img src="docs/img/tope.png" width="170" alt="Tope"><br><sub>Tope</sub></td><td align="center" valign="top"><img src="docs/img/medios.png" width="170" alt="Medios de pago"><br><sub>Medios de pago</sub></td><td align="center" valign="top"><img src="docs/img/tarjeta.png" width="170" alt="Tarjeta y resúmenes"><br><sub>Tarjeta y resúmenes</sub></td><td align="center" valign="top"><img src="docs/img/categorias.png" width="170" alt="Categorías"><br><sub>Categorías</sub></td></tr></table>

### Análisis, detalle de un gasto y ayuda

<table><tr><td align="center" valign="top"><img src="docs/img/gasto.png" width="170" alt="Detalle de un gasto, con sus acciones"><br><sub>Detalle de un gasto</sub></td><td align="center" valign="top"><img src="docs/img/analisis-categorias.png" width="170" alt="Por categoría"><br><sub>Por categoría</sub></td><td align="center" valign="top"><img src="docs/img/ayuda.png" width="170" alt="Ayuda de cada pantalla"><br><sub>Ayuda de cada pantalla</sub></td><td align="center" valign="top"><img src="docs/img/guia.png" width="170" alt="Guía inicial"><br><sub>Guía inicial</sub></td></tr></table>

### Modo oscuro

<table><tr><td align="center" valign="top"><img src="docs/img/oscuro-inicio.png" width="170" alt="Inicio"><br><sub>Inicio</sub></td><td align="center" valign="top"><img src="docs/img/oscuro-cargar.png" width="170" alt="Cargar un gasto"><br><sub>Cargar un gasto</sub></td><td align="center" valign="top"><img src="docs/img/oscuro-saldos.png" width="170" alt="Saldos"><br><sub>Saldos</sub></td><td align="center" valign="top"><img src="docs/img/oscuro-analisis.png" width="170" alt="Por categoría"><br><sub>Por categoría</sub></td><td align="center" valign="top"><img src="docs/img/oscuro-configuracion.png" width="170" alt="Configuración"><br><sub>Configuración</sub></td></tr></table>

## Fases

| Fase | Incluye | Estado |
|---|---|---|
| 1. Base | Ingreso con Google, crear hogar, reglas de acceso | Completa y probada en celulares |
| 2. Configuración | Miembros (con salida en un paso), invitaciones, medios, tarjetas, resúmenes, categorías, período, moneda predeterminada y tope | Completa y probada en celulares |
| 3. Gastos | Función `api` unificada, compras, cuotas, reintegros, fijos, carga de compras sin señal y múltiples monedas | Completa y probada en celulares |
| 4. Saldos, Inicio y Análisis | Saldos exigibles, pagos con confirmación, Inicio con tope y resumen, búsqueda y paginación de gastos, Análisis (gráficos), rediseño visual, tema claro/oscuro y ayuda integrada | Completa y probada en celulares |
| 5. Avisos y prueba real | Avisos push (gastos comunes, tope, pagos y resúmenes), borrar cuenta y APK instalable | Completa; en prueba real |

Fuera del MVP: iPhone, publicación en tiendas, importar resúmenes, ingresos y más de un hogar por persona.

## Tecnología

| Parte | Herramientas |
|---|---|
| App | Expo 58, React Native 0.88, React 19, Expo Router, TypeScript estricto, Zod |
| Datos en la app | TanStack Query con caché persistida en AsyncStorage (sesión, lecturas sin señal, cola de compras sin enviar y tema) |
| Backend | Supabase: PostgreSQL 17, RLS, Realtime, Edge Function `api` (Deno), Auth con Google |
| Pruebas | Jest (`app` y `api`), React Native Testing Library, pgTAP |
| Compilación y entregas | EAS Build (en la nube o local) y EAS Update (actualizaciones a distancia) |

## Arquitectura

```mermaid
flowchart LR
  App["App (Expo)"] -- "lectura filtrada por RLS + Realtime" --> DB[("PostgreSQL")]
  App -- "toda escritura" --> Api["Función api (rol hogarly_api)"]
  Api -- "como quien llama, con RLS" --> DB
  App -- "ingreso" --> Auth["Supabase Auth + Google"]
  Auth --> DB
```

- **Las reglas y el contrato viven en TypeScript** (`src/domain`), una sola vez: los usan la app y la función `api`, la única que escribe. La app solo lee (y recibe cambios en vivo por Realtime); la base guarda los invariantes, la privacidad y el límite del hogar.
- **Montos enteros** en la unidad mínima de cada moneda, y porcentajes en centésimas. Cada gasto, fijo, pago y tope guarda su moneda y no se convierten entre sí. Los porcentajes son positivos y suman 100.
- **Sin red:** las compras se guardan en una cola local y se envían en orden al recuperar señal; los reintegros y pagos requieren conexión. Si no se sabe si alguien tiene hogar, la app ofrece reintentar y nunca crear otro.

Cómo se lee, cómo se escribe, dónde vive cada regla y por qué: [ARCHITECTURE.md](ARCHITECTURE.md).

## Puesta en marcha

**Requisitos**

- Node 22.13+, 24.3+ o 26+.
- Docker en ejecución, para la base local.
- Un celular Android. No alcanza con Expo Go: el ingreso con Google es nativo.
- Acceso al proyecto de Expo y al de Supabase, o los propios.

**Pasos**

```bash
npm install
cp .env.example .env     # completar; ver la tabla
npm run db:start         # base local
npm run db:reset         # aplica las migraciones y carga los ejemplos
npm run check            # tiene que pasar todo
```

| Variable | Para qué |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Dirección del proyecto de Supabase |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Clave pública (publishable) |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Cliente **web** de Google |
| `GOOGLE_WEB_CLIENT_ID`, `GOOGLE_SECRET` | Solo para Supabase local |

Las `EXPO_PUBLIC_*` quedan dentro de la app: nunca pongas ahí un secreto. `.env` no se sube a git.

**Ingreso con Google:** hacen falta un cliente web y uno Android (`com.hogarly.app` más la huella SHA-1 de la firma). Ver [entornos](docs/entornos.md#ingreso-con-google).

**Ver la app:** instalá la compilación de desarrollo en el celular, conectalo al mismo wifi que la computadora y ejecutá:

```bash
npx expo start --dev-client
```

Los cambios de código llegan en segundos, sin recompilar.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run check` | Tipos, pruebas de la app y de `api`, y pruebas de base |
| `npm run typecheck` | Solo tipos |
| `npm test` | Pruebas de la app (proyecto Jest `app`) |
| `npm run test:api` | Pruebas de las operaciones de `api` en Node contra la base local (proyecto Jest `api`) |
| `npm run db:start` | Levanta la base local |
| `npm run db:reset` | **Borra los datos locales**, aplica las migraciones y carga los cinco hogares de ejemplo |
| `npm run db:test` | Pruebas de base (pgTAP) |
| `npm run db:types` | Regenera `src/lib/database.types.ts` desde la base local |
| `npm run api:serve` | Sirve la función `api` en local (`supabase/functions/.env.local`) |
| `npm run api:smoke` | Prueba de humo de `api` en local |
| `npm run api:smoke:remote` | Prueba de humo de `api` contra el remoto (crea y limpia una cuenta temporal) |
| `npm run cases:build` | Comprueba que los casos compartidos estén bien formados |

## Pruebas

`npm run check` necesita la base local levantada. Ejecuta verificación de tipos, pruebas de la app (`app`), pruebas de las operaciones de `api` contra PostgreSQL local (`api`) y pruebas de base con pgTAP. Cubre permisos, privacidad, integridad, períodos, reparto, compras, cuotas, reintegros, fijos, monedas, saldos, pagos, tope, cola sin señal y los cinco hogares de ejemplo.

Las reglas de fecha están solo en TypeScript: los casos de `shared-cases/` los prueba Jest (`src/domain/dateRule.test.ts` y `statement.test.ts`).

Las pruebas en celulares reales y los procedimientos de publicación están documentados en [entornos](docs/entornos.md).

## Base de datos y migraciones

- Están en `supabase/migrations/` y se aplican con la CLI de Supabase.
- **Una migración aplicada en remoto no se edita:** se corrige con otra nueva.
- Después de cambiar el esquema: `npm run db:reset && npm run db:types && npm run check`.
- `supabase db push` apunta a la base **local** si no se indica otra cosa. Para el remoto, primero se revisa y después se aplica (y si cambió `api`, se vuelve a desplegar):

```bash
npx supabase db push --remote --dry-run
npx supabase db push --remote --yes
npx supabase functions deploy api --remote --yes
```

- `supabase/config.jsonc` vale solo para el entorno local: los proveedores de ingreso y Realtime del remoto se configuran en su panel.
- El plan gratuito no incluye copias de seguridad: `scripts/backup.sh` las baja a la computadora y `scripts/restore-check.sh` comprueba que se puedan restaurar ([entornos](docs/entornos.md#copia-de-seguridad)).

## Compilar y actualizar para Android

| Perfil | Para qué |
|---|---|
| `development` | Desarrollo: carga el código desde la computadora |
| `preview` | APK autónomo con canal de actualizaciones `preview`, para probar sin la computadora |

Hace falta recompilar un APK solo al sumar o cambiar una librería nativa, modificar la configuración de Android o repartir una versión base nueva. Los dos perfiles usan el mismo identificador (`com.hogarly.app`): instalar uno reemplaza al otro.

**En la nube** (puede haber cola):

```bash
npx eas-cli build -p android -e preview
```

**En la computadora** (sin cola; probado en macOS con Java 21, NDK 27.1.12297006, CMake 3.22.1 y las plataformas 36 y 37.0 de Android):

```bash
export JAVA_HOME=~/.sdkman/candidates/java/21.0.5-tem
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
GOOGLE_SERVICES_JSON="$PWD/google-services.json" npx eas-cli build --local -p android -e preview --output hogarly-preview.apk
```

El perfil `preview` toma sus valores del entorno `preview` de EAS, no del `.env`. Guardá el APK fuera del repositorio.

**Actualizaciones a distancia (EAS Update):** cuando el cambio es solo de TypeScript/UI y la huella nativa (`fingerprint`) coincide con el APK instalado, los cambios se publican al canal `preview` sin recompilar. La app descarga la actualización al abrirse y la aplica en el siguiente inicio. Ver los comandos y comprobaciones en [entornos](docs/entornos.md#actualizaciones-a-distancia).

## Estructura

```
app/                Rutas (Expo Router: auth, onboarding, tabs, carga, gasto, fijo, saldos, configuración)
src/
  features/         analysis, auth, balances, expenses, help, home, household, invitations,
                    members, notifications, outbox, payment-methods, payments, recurring
  domain/           Reglas puras, sin dependencias (fechas, resúmenes, reparto, monedas, tope,
                    cuotas, reintegros, fijos, saldos, transferencias, pagos, permisos)
  contract/         Lo que acuerdan la app y la función api (zod)
  offline/          Caché persistida y cola de compras sin señal
  lib/              Cliente de Supabase, cliente de api, Realtime y tipos generados
  ui/               Componentes y tema claro/oscuro
  i18n/             Textos y formatos (es)
  test/             Configuración de pruebas de la app
supabase/
  functions/api/    Edge Function que escribe todo (operaciones en ops/)
  migrations/       Esquema, funciones SQL, permisos y políticas RLS
  tests/            Pruebas pgTAP
  seed.sql          Los cinco hogares de ejemplo, solo en local
shared-cases/       Casos de las reglas de fecha, que prueba Jest
scripts/            Casos compartidos, copias de seguridad, contraseña de hogarly_api, pruebas de humo y chequeo de monedas
docs/               Diseño, planes por fase y entornos
```

Las pruebas de la app están junto al código que prueban.

Cada capa importa solo de las de abajo: `app` → `features` → (`ui`, `lib`, `offline`, `i18n`) → `contract` → `domain`. La función usa `contract` y `domain`. Lo exige [architecture.test.ts](architecture.test.ts); el porqué está en [ARCHITECTURE.md](ARCHITECTURE.md).

## Seguridad y privacidad

- Se entra solo con Google; la app no maneja contraseñas.
- Cada hogar ve únicamente sus datos, por RLS. La función `api` verifica sesión y pertenencia, se conecta verificando el certificado SSL de Supabase y opera como quien llama bajo RLS.
- La privacidad de los gastos personales la decide cada persona; el hogar define el valor inicial. Si existe algún gasto privado, se oculta el cálculo global "Para saldar todo".
- Los respaldos en la nube de Android están desactivados (`allowBackup: false`) para que la sesión y la cola local no salgan del celular.
- Los secretos no se suben al repositorio ni van en variables `EXPO_PUBLIC_*`.

## Documentación

- [Arquitectura](ARCHITECTURE.md)
- [Diseño general](docs/superpowers/specs/2026-12-02-hogarly-design.md), [esquema SQL](docs/superpowers/specs/2026-12-02-hogarly-schema.sql) y [ajuste de diseño](docs/superpowers/specs/2026-12-03-hogarly-ajuste-d.md)
- Diseños específicos: [fase 4 (saldos y pagos)](docs/superpowers/specs/2026-12-12-hogarly-fase-4-design.md), [monedas](docs/superpowers/specs/2026-12-12-hogarly-monedas-design.md), [Inicio](docs/superpowers/specs/2026-12-12-hogarly-inicio-design.md), [rediseño](docs/superpowers/specs/2026-12-12-hogarly-rediseno-design.md) y [ayuda, contacto y tema](docs/superpowers/specs/2026-12-12-hogarly-ayuda-design.md)
- Planes de implementación por entrega en [`docs/superpowers/plans/`](docs/superpowers/plans/)
- [Entornos, límites, publicación y pruebas en celulares](docs/entornos.md)

Proyecto privado. Sin licencia de uso público.
