# Fronteras verificadas

## Para qué

El repo es público y forma parte de un portfolio. Se quiere una arquitectura prolija, que se pueda
mostrar y en la que pueda sumarse otra persona, sin sobreingeniería. Se esperan cambios después de las
pruebas de uso real, y las pruebas automáticas tienen que cuidarlos.

El código ya está casi en capas: `src/domain` solo depende de sí mismo y de `zod`, y las pantallas no
consultan la base. Falta cerrar las excepciones, hacer que una prueba las impida y contarlo.

## Qué se busca

- Cada capa importa solo de las de abajo, y una prueba falla si no.
- `src/domain` sin ninguna dependencia externa.
- Cada PR se comprueba solo en GitHub.
- Alguien que llega entiende la estructura y sus porqués en una página.

**Fuera de alcance:** capas para poder cambiar Supabase, repositorios o puertos, partir archivos
grandes, migraciones, APK nuevo, elegir licencia.

**Sería un fracaso:** que cambie algo que se ve en la app, que las reglas necesiten excepciones a cada
rato, o que el documento describa algo que el código no hace.

## Restricciones

- Sin dependencias ni scripts nuevos en `package.json`, y sin tocar `app.config.ts`: cambian la huella y
  la actualización deja de llegar al APK instalado.
- Las pruebas existentes pasan sin cambiar lo que comprueban. Solo cambian rutas de importación.
- Publicar la actualización, desplegar funciones y mergear se consultan cada vez.

## Enfoques

| Enfoque | A favor | En contra |
|---|---|---|
| **A. Fronteras explícitas y verificadas** (elegido) | Arregla lo real; cada etapa es chica | No exhibe hexagonal |
| B. A + hexagonal completa solo en compras | Muestra la técnica | Dos estilos conviviendo |
| C. Hexagonal en todo | Uniforme | Reescribir unas 40 operaciones sin beneficio para quien usa la app |

Las reglas se comprueban con una prueba de Jest propia. ESLint o `dependency-cruiser` sumarían
dependencias y tocarían `package.json`.

## Las capas

| Capa | Carpetas | Puede importar de |
|---|---|---|
| App | `app/` | todo lo de abajo |
| Módulos | `src/features/` (entre ellos, libremente) | módulos, compartidas, contrato, dominio |
| Compartidas | `src/ui`, `src/lib`, `src/offline`, `src/i18n` | compartidas, contrato, dominio |
| Contrato | `src/contract` | contrato, dominio, `zod` |
| Dominio | `src/domain` | dominio |
| Servidor | `supabase/functions` | servidor, contrato, dominio, sus paquetes |

Además, `app/` no llama a `callApi` ni importa `@/lib/supabase`: pasa por un módulo.

La prueba (`architecture.test.ts`, en la raíz, junto a `app.config.test.ts`) mira el código de
producción, incluidos los `import type`; las pruebas y sus ayudantes quedan fuera. Al fallar dice el
archivo, lo que importa y la regla.

## Etapa 1: ordenar la app

Un PR. No toca la base ni las funciones.

1. **Pruebas en GitHub** (`.github/workflows/check.yml`): en cada PR y en cada push a `main`,
   `npm ci`, Supabase local y `npm run check`. Sin secretos ni acceso a producción; las variables de
   Google llevan valores de relleno.
2. **La prueba de capas**, primero en rojo, y después:
   - `src/domain/api` pasa a `src/contract` (unos 44 archivos cambian la ruta).
   - `src/domain/outbox.ts` pasa a `src/offline/outbox.ts`: valida contra el contrato y solo lo usa la app.
   - `OutboxProvider` pasa a `src/features/outbox`: conoce sesión y gastos.
   - `CategoryGrid` se divide: el dibujo queda en `src/ui` (`CategoryTiles`), porque todo texto nativo
     vive ahí, y lo que sabe de categorías y permisos pasa a `src/features/household`.
   - `useRefresh` pasa a `src/features/recurring`.
   - `app/configuracion/perfil.tsx` guarda por una función de `src/features/members`.
3. **Nombre de la sesión:** `src/lib/supabase.ts` fija `storageKey` con el mismo valor que hoy calcula el
   SDK, y `SessionProvider` usa esa constante. Nadie tiene que volver a entrar.
4. **Lecturas y Realtime:** una prueba exige que cada clave de consulta esté en `TABLE_QUERIES` o en una
   lista de excepciones con su motivo. `category-usage`, `used-currencies`, `member-exit-status` y
   `search-expenses` entran al mapa con las tablas que leen; `household-summary` sale.
5. El README y el diseño original nombran las rutas nuevas y todos los módulos.

## Etapa 2: ordenar el servidor

Un PR. Cambia la función `api`, así que se despliega. Sin migraciones.

- `checkCurrency`, `householdToday` y `householdMembers` pasan a un módulo compartido de `ops/`.
- Una comprobación pasa a `src/domain` cuando decide con más de un dato o se repite en más de una
  operación. Candidatas: el reparto de `planSplit`, quién puede ser el pagador y el rango de fechas de
  un gasto fijo. Se quedan donde están las de existencia (`not_found`), las de versión (`stale`) y las
  comparaciones de una línea.
- Cada función nueva tiene sus pruebas sin base. Los errores y el orden en que salen no cambian: las
  pruebas actuales de `api` lo cuidan.

## Etapa 3: hacerlo visible

Un PR, solo documentos.

- `ARCHITECTURE.md` en la raíz, en español como el resto: diagrama de capas, el camino de una lectura y
  el de una escritura, dónde vive cada regla, qué garantiza la base, y las decisiones con su porqué
  (lectura directa con RLS, una sola función `api`, cola sin señal, por qué no hay repositorios).
- El README lo enlaza y muestra el estado de las pruebas.

## Cómo se comprueba

- Cada etapa: `npm run check` en la máquina y en GitHub.
- Etapa 1: la huella coincide con la del APK; publicada en `preview`, abre sin señal con la sesión ya
  iniciada y un gasto cargado sin señal se envía después.
- Etapa 2: `api:smoke:remote` después de desplegar, y cargar un gasto y un fijo desde el teléfono.

## Decisiones mías, para revisar

- Las pruebas de GitHub van en la etapa 1, para que las otras dos pasen por ellas.
- `ui`, `lib`, `offline` e `i18n` son una sola capa: separarlas agregaría reglas sin resolver nada.
- No se prohíbe que una operación del servidor use otra: confirmar un fijo es crear una compra.

## Queda para quien construya

- Versiones de Node y de las acciones en GitHub.
- Si alguna prueba depende de la zona horaria de la máquina (GitHub usa UTC), se corrige la prueba.
- Nombres de los módulos y funciones nuevos, y cómo la prueba encuentra las claves de consulta.

## Pendiente del dueño

Sin licencia, un repo público no da permiso para reutilizar ni aportar. No bloquea ninguna etapa.
