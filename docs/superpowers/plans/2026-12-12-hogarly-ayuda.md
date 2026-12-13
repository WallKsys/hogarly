# Ayuda, guía, contacto y tema Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Las explicaciones pasan detrás de una ⓘ, hay una guía "Cómo funciona", un "Acerca de" con contacto y se puede elegir tema claro u oscuro.

**Architecture:** Un solo componente `InfoButton` que abre la `Sheet` que ya existe; las piezas compartidas solo le dejan lugar. La guía son datos (temas y párrafos) con dos pantallas. El tema se pisa con `Appearance.setColorScheme`, así `useTheme` no cambia.

**Tech Stack:** Expo SDK 58, expo-router, React Native 0.88, AsyncStorage, Jest (proyecto `app`).

**Spec:** `docs/superpowers/specs/2026-12-12-hogarly-ayuda-design.md`

## Global Constraints

- Sin dependencias nuevas, sin cambios nativos, base ni `api`; no tocar los scripts de `package.json`. La huella tiene que seguir siendo la del APK.
- Textos en español en `src/i18n`; `Text` nativo solo dentro de `src/ui`.
- Todo lo que se toca es un botón de 48 de alto; la ⓘ es un botón de ícono, como "Atrás" y "Cerrar".
- Detrás de la ⓘ va solo lo que explica cómo funciona. Errores, advertencias y preguntas de confirmación quedan a la vista.
- La guía no afirma nada que el código no haga (no menciona avisos).
- Rama `ayuda`, sobre `pantallas`. No subir, publicar ni mergear sin el OK del dueño.

## Review Focus

1. Una ⓘ dentro de una hoja (las fechas "a mano" de un fijo o de una tarjeta): abre su hoja encima y al cerrarla se vuelve a la anterior con lo elegido. (Tarea 2)
2. Letra grande: la ⓘ no empuja el rótulo ni queda fuera de la pantalla. (Tarea 1)
3. Tema elegido: se mantiene al cerrar la app y al cerrar sesión; un valor guardado desconocido es "Como el celular". (Tarea 5)
4. Celular sin app de mail: "Escribinos" muestra la dirección y no falla en silencio. (Tarea 4)
5. Lo que dice la guía sobre salir del hogar y sobre pagos coincide con lo que la app hace hoy. (Tarea 3)

---

### Task 1: La ⓘ

**Files:**
- Create: `src/ui/InfoButton.tsx`, `src/ui/InfoButton.test.tsx`
- Modify: `src/ui/controls.tsx`, `src/i18n/es.ts`

**Interfaces:**
- Produces:
  - `InfoButton({ title, text }: { title: string; text: string | string[] })`: botón `information-outline` de 48, `accessibilityLabel` = `es.info.about(title)` (`Más información sobre <title>`); abre `Sheet` con ese `title` y un párrafo por texto.
  - `Screen` acepta `action?: ReactNode` (a la derecha de la fila del encabezado; la fila aparece aunque no haya título).
  - `Chips`, `Segmented` (rótulo aparte), `Field`, `SectionTitle` y `Group` aceptan `info?: ReactNode`, que va en la línea del rótulo. `controls.tsx` no importa `InfoButton` (evita el ciclo con `Sheet`).

- [ ] **Step 1: Pruebas.** El texto no está hasta tocar el botón; la hoja muestra título y párrafos y se cierra con `Cerrar`. Con `action` sin título la pantalla muestra flecha y botón. Con `info`, el rótulo y el botón comparten fila, el rótulo puede achicarse (`flexShrink: 1`) y el nombre accesible del campo no cambia.
- [ ] **Step 2: Run** `npx jest --selectProjects app InfoButton controls form` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS. **Commit** — `feat: botón de información`

### Task 2: Las explicaciones, detrás de la ⓘ

**Files:**
- Modify: `src/features/expenses/{ExpenseDetail,EditPurchase,RefundForm}.tsx`, `src/features/home/BudgetForm.tsx`, `src/features/outbox/NoEnviados.tsx`, `app/no-enviados.tsx`, `app/configuracion/{reparto,perfil,periodo,invitaciones}.tsx`, `app/configuracion/medio/[id]/{index,tarjeta/[cardId]}.tsx`, `src/features/recurring/RecurringForm.tsx`, `src/ui/DateRulePicker.tsx`, `src/i18n/es.ts`
- Test: los de esas pantallas

**Interfaces:**
- Consumes: `InfoButton`, `Screen.action`, `info` (Task 1).

| Texto (`es.`) | Dónde va la ⓘ | Título de la hoja |
|---|---|---|
| `expenses.editHelp`, ahora con "el medio de pago" | `action` del detalle cuando se edita | Qué se puede cambiar |
| `expenses.copies` | `action` de Cargar cuando hay compra vinculada | Qué copia |
| `budget.help` | `action` de Tope | Qué cuenta para el tope |
| `outbox.help` | `action` de Sin enviar | Sin señal |
| `settings.splitHelp` | `action` de Reparto | Qué cambia |
| `settings.visibilityHelp` | `info` de "Tus gastos personales" (Mi perfil) | Tus gastos personales |
| `settings.periodHelp` | `action` de Período | Qué cambia |
| `invitations.help` | `action` de Invitaciones | Cómo les llega |
| `invitations.claimHelp` | `info` de "¿Es alguien que ya está en la lista?" | Alguien de la lista |
| `methods.extraHelp` / `extraHelpDebit` | `info` de "¿Quiénes la usan?" | Tarjetas adicionales |
| `methods.cardLabelHelp` | `info` del nombre de la tarjeta | Nombre de la tarjeta |
| `recurring.autoHelp` | `info` de "Confirmar solo al llegar su día" | Confirmar solo |
| `dateRule.manualHelp` | `info` del rótulo de la regla, cuando es "A mano" | Fechas a mano |

No se tocan: `members.removeHelp`, `methods.archiveHelp`, `archiveCardHelp` (salen en la confirmación), `recurring.startsToday`, `dateRule.shortMonth`, `expenses.commonDetail` ni los textos del alta.

- [ ] **Step 1: Pruebas.** En cada fila de la tabla: el texto no se ve, y tocar `Más información sobre <título>` lo muestra. Editar gasto: la ⓘ no está al mirar y sí al editar. Actualizar las pruebas que buscaban `copies` y `extraHelp` a la vista. La ⓘ de "A mano" dentro de una hoja abre la suya encima y, al cerrarla, la primera sigue abierta con lo elegido.
- [ ] **Step 2: Run** `npx jest --selectProjects app` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS. **Commit** — `feat: las explicaciones, detrás de la i`

### Task 3: "Cómo funciona"

**Files:**
- Create: `src/i18n/guide.ts`, `app/configuracion/ayuda/{index,[tema]}.tsx`, `src/features/help/guide.test.tsx`
- Modify: `app/configuracion/index.tsx`, `src/i18n/es.ts`

**Interfaces:**
- Produces:
  - `guide: readonly { id: string; title: string; paragraphs: string[] }[]`, los doce temas de la tabla de la sección 2 del diseño, en ese orden; `id`: `alcance, reparto, privacidad, saldos, tarjetas, periodos, fijos, tope, monedas, reintegros, sin-senal, miembros`.
  - En Configuración, `Group` con título `Ayuda`, después de "El hogar", para todos; fila `Cómo funciona` → `/configuracion/ayuda`.

- [ ] **Step 1: Comprobar contra el código** cada afirmación de la tabla del diseño antes de redactarla (`src/domain/`, `supabase/functions/api/ops/`, migraciones). Lo que no sea así hoy se redacta como es hoy y se anota en el ledger.
- [ ] **Step 2: Pruebas.** Configuración muestra `Ayuda` → `Cómo funciona` para quien administra y para quien no. La lista muestra los doce títulos en orden; tocar uno muestra su título y sus párrafos; un `tema` desconocido muestra la lista. Cada tema tiene al menos dos párrafos de hasta 320 letras. Hechos fijados: `tope` dice `75` y `común`; `reparto` dice `100` y que lo cargado no cambia; `saldos` dice que baja cuando confirma quien cobra; `miembros` dice que salir **no salda las deudas**; ningún texto menciona "avisos" ni "notificaciones".
- [ ] **Step 3: Run** `npx jest --selectProjects app guide routing` → FAIL.
- [ ] **Step 4: Implementar.** Párrafos cortos, en segunda persona rioplatense, cada tema diciendo qué cambia según lo que se elija.
- [ ] **Step 5: Run** `npx jest --selectProjects app && npm run typecheck` → PASS. **Commit** — `feat: cómo funciona`

### Task 4: "Acerca de Hogarly" y Escribinos

**Files:**
- Create: `app/configuracion/acerca.tsx`, `src/features/help/{contact.ts,about.test.tsx}`
- Modify: `app/configuracion/index.tsx`, `src/ui/AppVersion.tsx`, `src/i18n/es.ts`

**Interfaces:**
- Consumes: el `Group` `Ayuda` (Task 3).
- Produces:
  - `versionText(): string` en `AppVersion.tsx` (lo que hoy muestra `AppVersion`).
  - `CONTACT_EMAIL = 'sith.walter@gmail.com'` y `contactUrl(version: string): string`: `mailto:` con `subject` = `[Contacto desde Hogarly]` y `body` = dos renglones en blanco y la versión, ambos con `encodeURIComponent`.

- [ ] **Step 1: Pruebas.** `contactUrl` da la dirección, el asunto codificado y la versión en el cuerpo. La pantalla muestra `Hogarly`, `es.signIn.tagline`, la versión y `Comentarios, errores o ideas para mejorar.`; tocar `Escribinos` llama `Linking.openURL(contactUrl(...))`; si rechaza, se lee `No pudimos abrir tu app de mail. Escribinos a sith.walter@gmail.com` y la dirección es seleccionable.
- [ ] **Step 2: Run** `npx jest --selectProjects app about` → FAIL.
- [ ] **Step 3: Implementar.** `Linking` de React Native.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS. **Commit** — `feat: acerca de y contacto`

### Task 5: Tema claro u oscuro

**Files:**
- Create: `src/ui/themeChoice.ts`, `src/ui/themeChoice.test.tsx`
- Modify: `app/_layout.tsx`, `app/configuracion/index.tsx`, `src/i18n/es.ts`

**Interfaces:**
- Produces:
  - `type ThemeChoice = 'system' | 'light' | 'dark'`; clave de AsyncStorage `hogarly-theme`.
  - `loadTheme(): Promise<ThemeChoice>` (lee, aplica y devuelve; ausente, desconocido o error = `system`).
  - `chooseTheme(choice): Promise<void>` (aplica y guarda).
  - Aplicar = `Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice)`.

- [ ] **Step 1: Pruebas.** Sin nada guardado aplica `unspecified`; con `dark` aplica `dark`; con `violeta` o si la lectura falla, `system`. En Configuración, dentro de "Tu cuenta", `Tema` con `Como el celular` (marcada), `Claro`, `Oscuro`; tocar `Claro` aplica y guarda, sin botón Guardar; al volver a abrir la pantalla sigue marcada. La app aplica lo guardado al arrancar, y no dibuja antes de leerlo. Cerrar sesión no borra la clave.
- [ ] **Step 2: Run** `npx jest --selectProjects app themeChoice routing` → FAIL.
- [ ] **Step 3: Implementar.** Las pastillas van en una `Card` dentro del `Group`.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS. **Commit** — `feat: elegir tema claro u oscuro`

### Task 6: La moneda del alta y "Avisos"

**Files:**
- Modify: `src/i18n/es.ts`, `app/configuracion/perfil.tsx`
- Test: `src/features/household/routing.test.tsx` y el de Mi perfil

- [ ] **Step 1: Pruebas.** El alta dice `Código de tres letras. Se sugiere al cargar. Se puede cambiar después.` Mi perfil no muestra `Avisos`, y guardar no manda `notifications`.
- [ ] **Step 2: Run** `npx jest --selectProjects app` → FAIL.
- [ ] **Step 3: Implementar.** La columna y la operación quedan como están.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS. **Commit** — `fix: texto de la moneda y avisos ocultos`

### Task 7: Cómo publicar y probar

**Files:**
- Modify: `docs/entornos.md`

- [ ] **Step 1:** Sección "Ayuda, contacto y tema: cómo publicarla y probarla": huella, `eas update` y tabla de prueba en el celular (cada ⓘ; "A mano" en un fijo; temas con letra grande; "Escribinos"; cada tema, cerrar y abrir; recorrer las pantallas en claro).
- [ ] **Step 2: Run** `npm run check` → código 0; `npx expo-updates fingerprint:generate --platform android` = `unzip -p ~/Downloads/hogarly-apk/hogarly-rediseno-3.apk assets/fingerprint`.
- [ ] **Step 3: Commit** — `docs: publicar la ayuda`
