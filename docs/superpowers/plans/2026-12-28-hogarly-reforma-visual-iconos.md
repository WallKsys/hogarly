# Reforma visual, rama 2: set propio de 120 íconos de categoría

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reemplazar los 24 íconos de línea de las categorías por 120 íconos de color propios (imágenes dentro de la app), en 11 grupos, con un tinte de fondo por grupo.

**Architecture:** Un módulo generado (`categoryIconSet.ts`) lista las 120 imágenes con clave, etiqueta y grupo. `categoryIcons.ts` decide qué clave muestra cada categoría (guardada, equivalente de un nombre viejo, o la de ejemplo por nombre). `CategoryBadge` dibuja el cuadrito tintado con la imagen; `IconPicker` muestra los grupos. El servidor no cambia: `icon` ya es texto libre.

**Tech Stack:** Expo / React Native (`Image`, `require` de PNG), Jest, TypeScript. Sin dependencias nuevas.

**Spec:** `docs/superpowers/specs/2026-12-28-hogarly-reforma-visual-design.md` (rama 2 de 3). Plantilla visual aprobada: https://claude.ai/artifact/2W5TkKmPvGeKZn4uRaU6WU

## Global Constraints

- No tocar `scripts` de `package.json` ni sumar dependencias (la huella de actualizaciones entra ambos). Los scripts nuevos van en `scripts/*.mjs` y se corren con `node`.
- Los colores solo viven en `src/ui/theme.ts` (test que lee el código). Todo `Text` pasa por `src/ui`.
- Origen de las imágenes: Noto Emoji, versión plana, `2D/png/128/emoji_u<codepoint>.png` del repo `googlefonts/noto-emoji` (imágenes bajo licencia Apache 2.0). Atribución visible en "Acerca de".
- El valor guardado en `icon` (texto, máx. 40) pasa a ser la clave nueva (`frutas`, `supermercado`…). Los valores viejos (`food-apple`, `cart`…) se siguen leyendo y se muestran con su equivalente; no hay migración de base.
- Una clave desconocida nunca deja un hueco: se muestra la inicial de la categoría.
- Ícono de línea (MaterialCommunityIcons) se mantiene para pestañas, botones y `Icon` en general; solo `CategoryMark` cambia.
- Rama `reforma-visual-iconos`, creada desde `reforma-visual-tema` (el PR #54 todavía no se fusionó); al fusionarse, rebasar sobre `main`.

## Review Focus

1. Categoría con `icon` guardado viejo (`cart`), nuevo (`supermercado`) o desconocido (`no-existe`): muestra el equivalente, la imagen, o la inicial; nunca nada.
2. Categoría sin `icon` pero con nombre de ejemplo ("Comida", "  salud "): conserva su ícono por nombre, ignorando mayúsculas y acentos.
3. Categoría con nombre que no es de ejemplo y sin ícono (p. ej. "Mascotas"): muestra la inicial, y el selector no tiene nada marcado.
4. Categoría "Otros": sigue al final de las listas (`isCatchAll`) y usa la imagen `otros`, no puntos suspensivos.
5. Modo oscuro: el fondo tintado cambia con el modo; el selector de 120 íconos no desborda con letra grande.

---

### Task 1: Imágenes y módulo del set

**Files:**
- Existe: `assets/category-icons/manifest.json` (120 filas: `key`, `label`, `group`, `cp` = codepoint de Noto sin `fe0f`, unido con `_`)
- Create: `assets/category-icons/<key>.png` × 120 (bajadas con el script)
- Create: `scripts/build-category-icons.mjs` (baja los PNG y escribe el módulo)
- Create: `src/ui/categoryIconSet.ts` (generado; se commitea)
- Test: `src/ui/categoryIconSet.test.ts`

**Interfaces:**
- Produces:
  - `type IconGroup = 'comida' | 'hogar' | 'servicios' | 'transporte' | 'salud' | 'ocio' | 'ropa' | 'ninos' | 'trabajo' | 'viajes' | 'varios'`
  - `const ICON_GROUPS: readonly IconGroup[]` (ese orden)
  - `const CATEGORY_ICON_SET: readonly { key: IconKey; label: string; group: IconGroup; source: ImageSourcePropType }[]`
  - `type IconKey` = unión de las 120 claves; `iconSource(key: IconKey): ImageSourcePropType`.

- [ ] **Step 1: Manifiesto.** Ya está armado y revisado en `assets/category-icons/manifest.json` (120 entradas con `key`, `label`, `group` ya como `IconGroup` y `cp`; las 24 claves de la Task 2 existen). Solo hay que commitearlo con la tarea.
- [ ] **Step 2: Test que falla** (`categoryIconSet.test.ts`): `test('son 120, sin repetir, con nombre y con imagen en assets')` (`CATEGORY_ICON_SET` de largo 120; claves únicas; etiquetas no vacías; cada grupo de `ICON_GROUPS` tiene al menos 10); y `test('cada PNG de assets/category-icons está en el set y viceversa')` leyendo el directorio con `node:fs` (como hace `src/ui/brand.test.ts`). Correrlo: falla porque el módulo no existe.
- [ ] **Step 3: Script** `scripts/build-category-icons.mjs`: lee el manifiesto, baja `https://raw.githubusercontent.com/googlefonts/noto-emoji/main/2D/png/128/emoji_u<cp>.png` a `assets/category-icons/<key>.png` si falta, y escribe `src/ui/categoryIconSet.ts` con un `require('../../assets/category-icons/<key>.png')` por entrada (Metro necesita `require` estático), con el encabezado `// Generado por scripts/build-category-icons.mjs: no editar a mano.`
- [ ] **Step 4: Correr** `node scripts/build-category-icons.mjs` y verificar que haya 120 PNG de 128×128. Peso total esperado: menos de 1 MB (`du -sk assets/category-icons`).
- [ ] **Step 5: Correr el test** (`npx jest --selectProjects app --testPathPatterns categoryIconSet`). Esperado: PASS. Si Jest no entiende el `require` de PNG, usar el transformador de assets del preset `jest-expo` (ya configurado en el proyecto; no sumar paquetes).
- [ ] **Step 6: Commit** `git add assets/category-icons scripts/build-category-icons.mjs src/ui/categoryIconSet.ts src/ui/categoryIconSet.test.ts && git commit -m "Set propio de 120 íconos de categoría"`.

### Task 2: Qué ícono muestra cada categoría

**Files:**
- Modify: `src/ui/categoryIcons.ts`
- Test: `src/ui/categoryIcons.test.ts` (se reescribe)

**Interfaces:**
- Consumes: `IconKey`, `CATEGORY_ICON_SET` de Task 1.
- Produces: `categoryIcon(category: { name: string; icon?: string | null }): IconKey | null`; `isCatchAll(category): boolean`; ya no exporta `CATEGORY_ICONS` (lo reemplaza `CATEGORY_ICON_SET`).

- [ ] **Step 1: Tests nuevos** (reemplazan los del archivo): `test.each` con `[name, icon, esperado]`: `['Comida', null, 'frutas']`, `['  salud ', undefined, 'medico']`, `['Mascotas', 'mascotas', 'mascotas']`, `['Comida', 'cart', 'supermercado']` (nombre viejo guardado), `['Comida', 'supermercado', 'supermercado']`, `['Mascotas', null, null]`, `['Mascotas', 'no-existe', null]`, `['Ropa', 'no-existe', 'ropa']`; `test('las ocho de ejemplo tienen ícono')`; `test('"Otros" usa la imagen otros')` (`categoryIcon({ name: 'Otros' })` es `'otros'`); `test('los 24 nombres viejos tienen equivalente en el set')` sobre el mapa `LEGACY_ICONS` exportado.
- [ ] **Step 2: Correr y ver fallar.**
- [ ] **Step 3: Implementar.** `LEGACY_ICONS: Record<string, IconKey>` con exactamente: `food-apple→frutas, cart→supermercado, silverware-fork-knife→comidas, coffee→cafe, home→casa, sofa→muebles, lightning-bolt→luz, water→agua, fire→gas, wifi→internet, bus→colectivo, car→auto, gas-station→nafta, heart-pulse→medico, pill→farmacia, school→estudios, tshirt-crew→ropa, paw→mascotas, baby-carriage→bebe, gift→regalos, airplane→vuelos, glass-cocktail→salidas, dumbbell→deportes, shape→otros`. Orden de resolución: clave nueva guardada → equivalente de nombre viejo → ícono de ejemplo por nombre (las ocho de `es.defaults.categories`, en orden: `frutas, casa, luz, colectivo, medico, salidas, ropa, otros`) → `null`. `isCatchAll`: ícono resuelto `otros` o nombre igual al último de los de ejemplo.
- [ ] **Step 4: Correr** el test del archivo: PASS (y `categoryUsage.test.ts`, que usa `isCatchAll`).
- [ ] **Step 5: Commit** `git commit -am "Qué ícono muestra cada categoría, con equivalencias de los viejos"`.

### Task 3: Tinte por grupo y `CategoryBadge`

**Files:**
- Modify: `src/ui/theme.ts` (campo nuevo `tints` en `Palette`, un color por `IconGroup`, claro y oscuro)
- Modify: `src/ui/CategoryMark.tsx` (dibuja la imagen)
- Create: `src/ui/CategoryBadge.tsx`
- Modify (llamadas): `src/features/expenses/ExpenseRow.tsx`, `src/features/expenses/ExpenseDetail.tsx:131`, `src/features/balances/CurrencySection.tsx:~73`, `src/features/recurring/RecurringList.tsx:~71`, `app/configuracion/categorias.tsx:~42`
- Test: `src/ui/categoryBadge.test.tsx`, `src/ui/theme.test.ts` (un caso nuevo)

**Interfaces:**
- Consumes: `categoryIcon`, `CATEGORY_ICON_SET`, `iconSource`.
- Produces: `CategoryMark({ category, color, size? })` (imagen si hay ícono; si no, la inicial con `color`); `CategoryBadge({ category }: { category: { name: string; icon?: string | null } })`: cuadrito de 40 con `borderRadius: 14` y fondo `colors.tints[grupo]` con la imagen a 28; sin ícono, fondo `colors.soft` y la inicial. Reemplaza a `<Circle><CategoryMark …/></Circle>` en las cinco llamadas (en `CurrencySection` solo en la rama de categoría; los íconos de pago y candado quedan en su `Circle`).

- [ ] **Step 1: Valores de `tints`** (claro / oscuro): `comida #dff3e6/#1e3a2b`, `hogar #fdf1c9/#4a3f17`, `servicios #fff2b8/#4a4210`, `transporte #fde9d3/#4a3318`, `salud #fbe0e3/#4b2329`, `ocio #f6dff7/#42254a`, `ropa #e3e8fb/#252c4d`, `ninos #ffe3d6/#4d2c1f`, `trabajo #dcebf5/#1f3a4d`, `viajes #e6e3f8/#2f2a52`, `varios #e6e9ec/#2b3238`.
- [ ] **Step 2: Tests** (rojos primero): en `theme.test.ts`, `test('cada grupo tiene tinte claro y oscuro')` recorriendo `ICON_GROUPS`; en `categoryBadge.test.tsx`: con `{ name: 'Comida' }` hay una imagen (`getByTestId('icono-frutas')`) y el fondo es `palettes.light.tints.comida`; con `{ name: 'Mascotas' }` no hay imagen y se ve la `M`; con `{ name: 'X', icon: 'cart' }` hay `icono-supermercado`; en oscuro el fondo es `palettes.dark.tints.comida`.
- [ ] **Step 3: Implementar** `theme.ts`, `CategoryMark` (con `testID={\`icono-${key}\`}` en la `Image` y `accessibilityElementsHidden`/`importantForAccessibility="no"`), `CategoryBadge`, y cambiar las cinco llamadas.
- [ ] **Step 4: Correr** `npx tsc --noEmit` y `npx jest --selectProjects app`. Los tests que buscaban `icono-food-apple` y similares (grep `icono-` en `*.test.tsx`) se actualizan a la clave nueva.
- [ ] **Step 5: Commit** `git commit -am "El ícono de una categoría es una imagen sobre un fondo tintado por grupo"`.

### Task 4: Selector por grupos

**Files:**
- Modify: `src/ui/IconPicker.tsx`, `src/i18n/es.ts` (`es.categories.icons` se reemplaza por `es.categories.iconGroups: Record<IconGroup, string>`)
- Modify: `src/features/household/AddCategory.tsx`, `app/configuracion/categorias.tsx` (tipo `IconKey` en lugar de `IconName`)
- Test: `src/ui/IconPicker.test.tsx` (se actualiza)

**Interfaces:**
- Consumes: `CATEGORY_ICON_SET`, `ICON_GROUPS`, `IconKey`.
- Produces: `IconPicker({ value: IconKey | null, onChange: (value: IconKey) => void })`.

- [ ] **Step 1: Tests:** `test('muestra 11 grupos con título y los 120 íconos')` (11 encabezados con `getAllByRole('header')` de los nombres de grupo; 120 `radio`); `test('seis por fila, de borde a borde')` (cada celda `width: '16.666…%'`); `test('se elige uno y queda marcado')` con `value="mascotas"` marcado y `onChange` llamado con `'auto'` al tocar `Auto`; `test('sin valor no hay nada marcado')`.
- [ ] **Step 2: Correr y ver fallar.**
- [ ] **Step 3: Implementar.** Un `Label` por grupo (`es.categories.iconGroups[g]`) y debajo su grilla de seis por fila; cada celda es un `Pressable` `radio` con `accessibilityLabel` = etiqueta del ícono, la imagen adentro (sobre el tinte del grupo cuando no está marcada; marcada, con borde `colors.accent`). Textos de grupo en `es.ts`: `Comida`, `Hogar`, `Servicios`, `Transporte`, `Salud`, `Ocio y salidas`, `Ropa y belleza`, `Niños y mascotas`, `Trabajo y dinero`, `Regalos y viajes`, `Varios`.
- [ ] **Step 4: Con letra grande** el selector sigue en seis por fila (las celdas son de ancho porcentual; no se desbordan). Cubrirlo con un test que mockee `fontScale: 1.5` y compruebe que los 120 siguen presentes.
- [ ] **Step 5: Correr** `npx tsc --noEmit && npx jest --selectProjects app`. PASS.
- [ ] **Step 6: Commit** `git commit -am "El selector de íconos muestra los 120, por grupos"`.

### Task 5: Atribución y cierre

**Files:**
- Modify: `src/i18n/es.ts` (`es.about.credits`), `app/configuracion/acerca.tsx`
- Modify: `docs/superpowers/specs/2026-12-28-hogarly-reforma-visual-design.md` (avance)
- Test: `src/features/help/…` o el test de "Acerca de" existente (buscar con grep; si no hay, `app/configuracion/acerca.test.tsx` nuevo)

- [ ] **Step 1: Test** que `Acerca de` muestra el crédito: `es.about.credits` = `'Íconos de categorías: Noto Emoji, de Google (licencia Apache 2.0).'`.
- [ ] **Step 2: Implementar** una `Help` con ese texto bajo la versión.
- [ ] **Step 3: Verificación completa:** `npx tsc --noEmit`, `npx jest --selectProjects app --forceExit` (todo verde) y `npx expo-updates fingerprint:generate --platform android | python3 -c "import sys,json;print(json.load(sys.stdin)['hash'])"` debe dar `d4f2909c8a3ab2a827dc216244758dc0a99b30c6` (el mismo de la rama 1: los PNG no entran en la huella).
- [ ] **Step 4: Actualizar el diseño** (avance de la rama 2, con el peso medido de `assets/category-icons`).
- [ ] **Step 5: Mirarlo en el celular** (Configuración › Categorías, el selector, Gastos y Cargar, en claro y oscuro).
- [ ] **Step 6: Commit y PR** de `reforma-visual-iconos` contra `reforma-visual-tema` (o `main` si #54 ya se fusionó).

## Autorevisión

- Cobertura del diseño: set de 120 (T1), equivalencias de nombres viejos y claves guardadas (T2), tinte por grupo y fila con ícono de color (T3), selector por grupos (T4), atribución de licencia y peso medido (T5). Selector con búsqueda queda fuera, como dice el diseño.
- Consistencia de nombres: `IconKey`, `IconGroup`, `CATEGORY_ICON_SET`, `iconSource`, `CategoryBadge`, `LEGACY_ICONS` iguales en todas las tareas.
- Decisión mía: las etiquetas en español de los 120 íconos viven en el módulo generado (son datos, como `es.defaults`); solo los nombres de grupo van en `es.ts`.
