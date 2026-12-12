# Rediseño, entrega 1 (base): plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Toda la app cambia de cara (verde, tarjetas, claro y oscuro, barra de abajo nueva) sin cambiar lo que hace ni las disposiciones actuales, y queda instalada con el único APK nuevo del rediseño.

**Architecture:** Un tema en `src/ui/theme.ts` que sigue al celular. Los componentes de `src/ui/controls.tsx` conservan nombres, firmas y roles de accesibilidad, así las pantallas cambian solas. Se suman el bloque de arriba, la flecha para volver y la barra con íconos.

**Tech Stack:** Expo 58, expo-router, React Native 0.88, `@expo/vector-icons` (MaterialCommunityIcons), `expo-system-ui`, `@react-native-community/datetimepicker`, Jest con Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-12-hogarly-rediseno-design.md`

## Global Constraints

- Sin cambios en `supabase/` ni en `src/domain/`. Quién ve qué queda igual para todas las personas.
- Colores, claro / oscuro: fondo `#f2f6f4` / `#0f1412`; tarjeta `#ffffff` / `#1a221f`; texto `#14201b` / `#e8efeb`; secundario `#65726c` / `#93a29b`; acento `#1f6f54` / `#5fcba2`; sobre acento `#ffffff` / `#08231a`; acento suave `#dfeee7` / `#1f382e`; bloque `#1f5f4a` / `#174a39`; aviso `#8a5a00` / `#6e4900`; superado `#9f2a20` / `#7d241d`; a favor `#1f7a4d` / `#5fcba2`; sobre el bloque `#ffffff` en los dos.
- Tarjetas radio 18, botones radio 14, alto mínimo de toque 48. Título 22, texto 14 a 16. Letra del sistema, respeta el tamaño del celular.
- Contraste de texto de al menos 4,5 a 1.
- Textos en español, todos en `src/i18n/es.ts`.
- Commits en español, con la línea de coautoría.
- Las tres librerías nativas entran en esta entrega (un solo APK), aunque el calendario se use recién en la 2.
- Las piezas que piden disposiciones nuevas (hoja desde abajo, grilla, selector partido, número y barra del bloque, sus tres tonos) se arman en la entrega que las usa primero, no acá.

## Review Focus

1. Celular en oscuro: ningún texto puede quedar negro sobre fondo oscuro, tampoco los que no pasan por `controls.tsx` (tarea 5).
2. La barra de estado queda con letras claras después de salir de Inicio y no se lee en claro (tarea 3).
3. Letra del celular en grande: nada con alto fijo; el botón Cargar no se rompe (tareas 3 y 4).
4. Nombre de hogar largo en el bloque: baja de renglón y el engranaje sigue a la vista (tarea 5).
5. Instalar el APK encima del anterior conserva la sesión y los gastos sin enviar (tarea 6, a mano).

---

### Task 1: Librerías nativas

**Files:** Modify: `package.json`, `package-lock.json`, `app.config.ts` (solo si el instalador suma un plugin)

- [ ] **Step 1:** `npx expo install @expo/vector-icons expo-system-ui @react-native-community/datetimepicker`
- [ ] **Step 2:** `npm run typecheck && npm test` → pasa; `npx expo config --type public` muestra `userInterfaceStyle: 'automatic'` y ninguna advertencia de `userInterfaceStyle`.
- [ ] **Step 3:** Commit `build: íconos, modo oscuro en Android y calendario del sistema`

### Task 2: Tema

**Files:** Create: `src/ui/theme.ts`, `src/ui/useScheme.ts`, `src/ui/theme.test.ts`

**Interfaces — Produces:**
- `type Palette = { bg; card; text; muted; accent; onAccent; soft; hero; heroWarn; heroOver; onHero; positive; error; line: string }`
- `palettes: { light: Palette; dark: Palette }` (error `#b3261e` / `#ff8a80`; línea `#c9d5cf` / `#34423c`)
- `useTheme(): { colors: Palette; dark: boolean }`
- `makeStyles<T>(factory: (c: Palette) => T): () => T` (crea con `StyleSheet.create`, una vez por tema)
- `useScheme.ts`: `export { useColorScheme as useScheme } from 'react-native';` (las pruebas lo reemplazan para pedir oscuro)

- [ ] **Step 1: Prueba que falla** en `theme.test.ts`, con una función local `ratio(a, b)` (contraste WCAG):

```ts
test.each(['light', 'dark'] as const)('en %s todo texto se lee sobre su fondo', (mode) => {
  const c = palettes[mode];
  const pairs = [[c.text, c.bg], [c.text, c.card], [c.muted, c.bg], [c.muted, c.card], [c.onAccent, c.accent],
    [c.accent, c.soft], [c.accent, c.card], [c.positive, c.card], [c.error, c.bg], [c.error, c.card],
    [c.onHero, c.hero], [c.onHero, c.heroWarn], [c.onHero, c.heroOver]];
  for (const [fg, bg] of pairs) expect({ fg, bg, ok: ratio(fg!, bg!) >= 4.5 }).toEqual({ fg, bg, ok: true });
});
```

- [ ] **Step 2:** `npx jest --selectProjects app theme` → FALLA (no existe el módulo).
- [ ] **Step 3:** Implementar. Si un par no llega a 4,5, ajustar ese color lo mínimo y anotarlo en el documento de diseño.
- [ ] **Step 4:** La prueba pasa. **Step 5:** Commit `feat: tema claro y oscuro`

### Task 3: Componentes, bloque de arriba y flecha para volver

**Files:** Create: `src/ui/Icon.tsx`, `src/ui/Hero.tsx`, `src/ui/controls.test.tsx`; Modify: `src/ui/controls.tsx`, `src/i18n/es.ts`

**Interfaces — Consumes:** tarea 2. **Produces:**
- `Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string })`, `IconName = keyof typeof MaterialCommunityIcons.glyphMap`
- `Screen({ title?, back?: boolean, hero?: ReactNode, children })`: con `back`, flecha con etiqueta `es.nav.back` que hace `router.back()`, o `router.replace('/')` si no hay a dónde. Con `hero`, el bloque va a todo el ancho y el contenido en una hoja redondeada que lo monta.
- `Card({ children }: { children: ReactNode })`
- `Hero({ title, caption?, action?: ReactNode })`: con foco pone la barra de estado clara y al perderlo la vuelve a `'auto'` (`useFocusEffect` + `setStatusBarStyle` de `expo-status-bar`).
- `es.nav = { back: 'Atrás', load: 'Cargar' }` ("Volver" ya lo usan otros botones).
- El resto de `controls.tsx` conserva sus firmas. `Row`, `InfoRow` y `CheckRow` se ven como tarjetas; `Row` usa `chevron-right` y `CheckRow`, `check`.

- [ ] **Step 1: Pruebas que fallan** en `controls.test.tsx`:

```tsx
test('la flecha vuelve a la pantalla anterior', async () => {
  // renderScreen con <Screen back title="X">; tocar getByLabelText(es.nav.back) deja screen.getPathname() en '/'
});
test('sin back no hay flecha', /* queryByLabelText(es.nav.back) es null */);
test('en oscuro las pantallas usan la paleta oscura', /* con useScheme en 'dark', el título tiene color palettes.dark.text */);
test('el bloque de arriba aclara la barra de estado solo mientras se mira', /* setStatusBarStyle: 'light' al entrar, 'auto' al navegar a otra ruta */);
test('las filas crecen con la letra', /* el estilo de Row, Button y Field tiene minHeight 48 y ningún height */);
```

- [ ] **Step 2:** Fallan. **Step 3:** Implementar. **Step 4:** `npm test` entero pasa sin tocar pruebas existentes.
- [ ] **Step 5:** Commit `feat: componentes con el estilo nuevo, bloque de arriba y flecha para volver`

### Task 4: Barra de abajo y colores de navegación

**Files:** Modify: `app/(tabs)/_layout.tsx`, `app/_layout.tsx`; Test: `src/features/household/routing.test.tsx`

**Interfaces — Consumes:** `useTheme`, `Icon`, `es.nav.load`.

Barra: Inicio (`home-outline`), Gastos (`format-list-bulleted`), Saldos (`swap-horizontal`), **Cargar** (`plus`), en ese orden. Cargar es un `tabBarButton` en forma de pastilla con el acento, texto con `maxFontSizeMultiplier={1.3}`, que hace `router.push('/carga')`. Saldos sigue oculta si el hogar no divide. En `app/_layout.tsx`: `ThemeProvider` de `expo-router` con fondo, tarjeta, texto, línea y acento del tema, y `<StatusBar style="auto" />`.

- [ ] **Step 1: Pruebas que fallan** en `routing.test.tsx`: `la barra ofrece Cargar al final y abre la carga` (se ven `es.home.tab`, `es.expenses.tab`, `es.balances.tab`, `es.nav.load`; tocar Cargar deja el path en `/carga`) y, en el caso existente de hogar sin división, que `es.balances.tab` no está y `es.nav.load` sí.
- [ ] **Step 2:** Fallan. **Step 3:** Implementar. **Step 4:** `npm test` pasa.
- [ ] **Step 5:** Commit `feat: barra de abajo con íconos y botón Cargar`

### Task 5: Lo que no pasa por los componentes

**Files:** Modify: `app/(tabs)/index.tsx`, `app/(auth)/ingresar.tsx`, `src/ui/SplitEditor.tsx`, `src/ui/DateRulePicker.tsx`, `app/carga/index.tsx`, `app/no-enviados.tsx`, `app/gasto/[id].tsx`, `app/fijo/**`, `app/saldos/[otherId].tsx`, `app/configuracion/**`, `app/(onboarding)/periodo.tsx`, `app/(onboarding)/miembros.tsx`, `src/features/payment-methods/MethodPage.tsx`; Create: `src/ui/colors.test.ts`; Test: `src/features/household/routing.test.tsx`

- Inicio: `hero={<Hero title={nombre} caption={período} action={engranaje} />}`; el engranaje (`cog-outline`) lleva etiqueta `es.settings.title` y va a `/configuracion`. Sale la fila "Configuración" y las etiquetas de período. El resto queda, con los miembros en `InfoRow`.
- `back` en todo `Screen` de las rutas listadas (no en las tres pestañas, `hogar`, ingreso, invitación ni las de `app/_layout.tsx`).
- `ingresar`, `SplitEditor` y el `gap` de `DateRulePicker`: colores del tema; el botón de ingreso pasa a ser `Button`, conservando `busy`.

- [ ] **Step 1: Pruebas que fallan.** En `colors.test.ts`, recorriendo con `fs` los `.ts` y `.tsx` de `app/` y `src/` que no sean pruebas:

```ts
test('los colores salen del tema', () => {
  expect(files.filter((f) => !f.endsWith('src/ui/theme.ts') && /#[0-9a-fA-F]{3,8}\b|rgba?\(|'(white|black)'/.test(read(f)))).toEqual([]);
});
test('todo texto nativo pasa por src/ui', () => {
  expect(files.filter((f) => !f.includes('src/ui/') && /import \{[^}]*\b(Text|TextInput)\b[^}]*\} from 'react-native'/.test(read(f)))).toEqual([]);
});
```

En `routing.test.tsx`: los dos casos que tocan `es.settings.title` pasan a `getByLabelText`, y se agrega `un nombre de hogar largo deja el engranaje a la vista` (nombre de 40 caracteres; el título tiene `flexShrink: 1` y el engranaje está).
- [ ] **Step 2:** Fallan y la lista de archivos es la esperada. **Step 3:** Implementar. **Step 4:** `npm run check` pasa.
- [ ] **Step 5:** Commit `feat: Inicio, ingreso y editores con el estilo nuevo`

### Task 6: APK, prueba y PR

**Files:** Modify: `docs/entornos.md`

- [ ] **Step 1:** Sumar en `docs/entornos.md` la sección "Prueba del rediseño, entrega 1", con esta tabla de casos (columna de resultado vacía): instala encima y sigue la sesión; un gasto cargado sin señal antes de actualizar sigue en "Sin enviar" y sale; claro y oscuro en Inicio, Gastos, Cargar, Saldos, un detalle, Configuración e ingreso; cambiar el modo con la app abierta; barra de estado legible al ir y volver de Inicio; letra del celular al máximo en Inicio y la barra; la flecha vuelve en cada pantalla interior; sin división no está Saldos; cargar un gasto pide los mismos toques que antes.
- [ ] **Step 2:** `npm run check` → todo pasa.
- [ ] **Step 3:** Armar el APK (en segundo plano): `export JAVA_HOME=~/.sdkman/candidates/java/21.0.5-tem ANDROID_HOME=/opt/homebrew/share/android-commandlinetools && npx eas-cli build --local -p android -e preview --non-interactive --output ~/Downloads/hogarly-apk/hogarly-rediseno-1.apk`
- [ ] **Step 4:** Revisión final de la rama, push y PR `rediseno` → `main`.
- [ ] **Step 5:** El dueño instala el APK **en los dos celulares** (el anterior deja de recibir actualizaciones) y recorre la tabla. Mergear solo con su OK.
