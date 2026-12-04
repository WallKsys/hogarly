# Hogarly

App para llevar los gastos de un hogar: cuánto se gastó, cuánto está comprometido y quién le debe a quién.

Busca **orden, previsibilidad y practicidad al cargar**, y se adapta a cualquier hogar: miembros, repartos, medios de pago, períodos, categorías y tope son configuración, no código.

> **Estado:** en desarrollo, fase 2 de 5. Hoy permite entrar con Google, crear un hogar y configurarlo. Todavía no se cargan gastos.

## Contenido

- [Fases](#fases)
- [Tecnología](#tecnología)
- [Arquitectura](#arquitectura)
- [Puesta en marcha](#puesta-en-marcha)
- [Comandos](#comandos)
- [Pruebas](#pruebas)
- [Base de datos y migraciones](#base-de-datos-y-migraciones)
- [Compilar para Android](#compilar-para-android)
- [Estructura](#estructura)
- [Seguridad y privacidad](#seguridad-y-privacidad)
- [Documentación](#documentación)

## Fases

| Fase | Incluye | Estado |
|---|---|---|
| 1. Base | Ingreso con Google, crear hogar, reglas de acceso | Programada; prueba en celulares en curso |
| 2. Configuración | Miembros, invitaciones, medios, tarjetas, resúmenes, categorías, período | Programada; falta la prueba en celulares |
| 3. Gastos | Carga, cuotas, reintegros, fijos, carga sin señal | Pendiente |
| 4. Saldos y gráficos | Saldos, pagos con confirmación, inicio completo, análisis | Pendiente |
| 5. Avisos y prueba real | Avisos, borrar cuenta, prueba de uso | Pendiente |

Fuera del MVP: iPhone, publicación en tiendas, importar resúmenes, ingresos y más de un hogar por persona.

## Tecnología

| Parte | Herramientas |
|---|---|
| App | Expo 58, React Native 0.88, React 19, Expo Router, TypeScript estricto |
| Datos en la app | TanStack Query, AsyncStorage (solo la sesión) |
| Backend | Supabase: PostgreSQL 17, RLS, Auth con Google |
| Pruebas | Jest, React Native Testing Library, pgTAP |
| Compilación | EAS Build, en la nube o local |

## Arquitectura

```mermaid
flowchart LR
  App["App (Expo)"] -- "lectura filtrada por RLS" --> DB[("PostgreSQL")]
  App -- "toda escritura" --> Api["Función api (rol hogarly_api)"]
  Api -- "como quien llama, con RLS" --> DB
  App -- "ingreso" --> Auth["Supabase Auth + Google"]
  Auth --> DB
```

- **Las reglas viven en TypeScript** (`src/domain`), una sola vez: las usan la app para mostrar y la función `api`, la única que escribe. La app solo lee; la base guarda los invariantes, la privacidad y el límite del hogar.
- **Montos enteros** en la unidad mínima de la moneda, y porcentajes en centésimas. Los porcentajes son positivos y suman 100.
- **Sin red no se asume nada:** si no se sabe si alguien tiene hogar, la app ofrece reintentar y nunca crear otro.

Más detalle en el [diseño](docs/superpowers/specs/2026-12-02-hogarly-design.md).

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
| `npm test` | Solo pruebas de la app |
| `npm run db:start` | Levanta la base local |
| `npm run db:reset` | **Borra los datos locales**, aplica las migraciones y carga los cinco hogares de ejemplo |
| `npm run db:test` | Pruebas de base (pgTAP) |
| `npm run db:types` | Regenera `src/lib/database.types.ts` desde la base local |
| `npm run cases:build` | Comprueba que los casos compartidos estén bien formados |

## Pruebas

`npm run check` necesita la base local levantada. Cubre, entre otras cosas, permisos, privacidad, integridad, períodos, reparto, saldos y el recorrido de ingreso y creación del hogar.

Las reglas de fecha están solo en TypeScript: los casos de `shared-cases/` los prueba Jest (`src/domain/dateRule.test.ts` y `statement.test.ts`).

Lo que solo se puede ver en un celular, con sus resultados, está en [entornos](docs/entornos.md#prueba-de-la-fase-1).

## Base de datos y migraciones

- Están en `supabase/migrations/` y se aplican con la CLI de Supabase.
- **Una migración aplicada en remoto no se edita:** se corrige con otra nueva.
- Después de cambiar el esquema: `npm run db:reset && npm run db:types && npm run check`.
- `supabase db push` apunta a la base **local** si no se indica otra cosa. Para el remoto, primero se revisa y después se aplica:

```bash
npx supabase db push --remote --dry-run
npx supabase db push --remote
```

- `supabase/config.jsonc` vale solo para el entorno local: los proveedores de ingreso del remoto se configuran en su panel.
- El plan gratuito no incluye copias de seguridad.

## Compilar para Android

| Perfil | Para qué |
|---|---|
| `development` | Desarrollo: carga el código desde la computadora |
| `preview` | APK autónomo, para probar sin la computadora |

Hace falta recompilar solo al sumar una librería nativa, al cambiar la configuración de Android o para repartir un APK. Los dos perfiles usan el mismo identificador: instalar uno reemplaza al otro.

**En la nube** (puede haber cola):

```bash
npx eas-cli build -p android -e preview
```

**En la computadora** (sin cola; probado en macOS con Java 21, NDK 27.1.12297006, CMake 3.22.1 y las plataformas 36 y 37.0 de Android):

```bash
export JAVA_HOME=~/.sdkman/candidates/java/21.0.5-tem
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
npx eas-cli build --local -p android -e preview --output hogarly-preview.apk
```

El perfil `preview` toma sus valores del entorno `preview` de EAS, no del `.env`. Guardá el APK fuera del repositorio.

## Estructura

```
app/                Rutas (Expo Router)
src/
  features/         auth, household, members, invitations, payment-methods
  domain/           Cálculo puro: fechas, resúmenes, reparto, monedas
  lib/              Cliente de Supabase y tipos generados
  ui/               Componentes
  i18n/             Textos y formatos
supabase/
  functions/api/    La función que escribe todo (operaciones en ops/)
  migrations/       Esquema, permisos y políticas
  tests/            Pruebas pgTAP
  seed.sql          Los cinco hogares de ejemplo, solo en local
shared-cases/       Casos de las reglas de fecha, que prueba Jest
scripts/            Generador de los casos compartidos
docs/               Diseño, planes y entornos
```

Las pruebas de la app están junto al código que prueban.

## Seguridad y privacidad

- Se entra solo con Google; la app no maneja contraseñas.
- Cada hogar ve únicamente sus datos, por RLS. Las funciones verifican sesión y pertenencia.
- La privacidad de los gastos personales la decide cada persona; el hogar define el valor inicial.
- Los secretos no se suben al repositorio ni van en variables `EXPO_PUBLIC_*`.

## Documentación

- [Diseño](docs/superpowers/specs/2026-12-02-hogarly-design.md) y [esquema SQL](docs/superpowers/specs/2026-12-02-hogarly-schema.sql)
- [Plan de la fase 1](docs/superpowers/plans/2026-12-02-hogarly-fase-1.md) y [plan de la fase 2](docs/superpowers/plans/2026-12-02-hogarly-fase-2.md)
- [Entornos, límites y resultados de las pruebas](docs/entornos.md)

Proyecto privado. Sin licencia de uso público.
