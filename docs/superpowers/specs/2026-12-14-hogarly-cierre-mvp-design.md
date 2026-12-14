# Cierre del MVP: pantallas de error, ayuda por pantalla y guía inicial

## Para qué

Que quien usa Hogarly por primera vez pueda cargar y configurar sin leerse "Cómo funciona", y que ninguna falla deje una pantalla muda o una app que se cierra.

**Objetivos**

- Toda falla dice qué pasó y qué hacer.
- Cada pantalla explica, a un toque, qué hace y qué es cada cosa que pide.
- Al tener hogar, un recorrido corto presenta lo necesario para usar la app.

**Fuera de este diseño:** funciones nuevas (ingresos, iPhone), globos que señalan botones, reportar fallas a un servicio externo. La copia de seguridad, la versión 1.0.0 y el APK final van aparte.

**No debe pasar:** que la ayuda estorbe a quien ya sabe usar la app; que volver a entrar borre gastos sin enviar.

**Restricciones:** sin librerías nativas ni cambios en `scripts` de `package.json` (todo sale por `eas update`); sin migraciones ni cambios en `api`; textos en español, en `src/i18n`.

## Opciones consideradas

| Opción | A favor | En contra |
|---|---|---|
| **A. Tarjetas desde abajo** (elegida) | Usa la hoja que ya existe; no depende de dónde está cada botón | No señala el botón |
| B. Globos que señalan cada botón | Más guiado | Hay que medir la pantalla y ajustarlo por celular y tamaño de letra; se rompe al cambiar una pantalla |
| C. Solo ampliar "Cómo funciona" | Casi nada de código | No reduce la fricción: hay que ir a leer |

## 1. Pantallas de error

Se parte de lo que hay: `QueryStatus` (espera o reintento), el texto de error al guardar y "ya no existe" en gasto y fijo.

| Caso | Hoy | Queda |
|---|---|---|
| La app falla al dibujar una pantalla | No hay nada propio | "Algo salió mal", con Reintentar y Volver a Inicio (`ErrorBoundary` en la ruta raíz) |
| Algo no carga | Siempre "No pudimos conectarnos" | Distingue sin señal ("No hay señal") de otra falla ("No pudimos traer los datos"); las dos con Reintentar |
| Algo ya no existe | Solo gasto y fijo | También miembro, medio, tarjeta, resumen, detalle de saldo y confirmar fijo |
| Dirección desconocida (un aviso viejo) | La de Expo | "No encontramos esa pantalla", con Ir a Inicio |
| La sesión venció | Un texto debajo del botón | Pantalla "Tu sesión venció" con Volver a entrar, sin borrar los gastos sin enviar |
| Ya no sos parte del hogar | Salta a crear hogar sin decir nada | Lo dice antes de ofrecer crear otro |
| Falla al guardar, o sin señal al guardar | Texto junto al botón | Igual: no se pierde lo escrito |

Lo que la pantalla de falla no puede atrapar: un cierre de la parte nativa.

## 2. Ayuda por pantalla

- Un **?** en el encabezado de cada pantalla (en Inicio, sobre el bloque de color).
- Abre una hoja: una línea con qué hace la pantalla y una por cada cosa que pide o muestra.
- **No se abre sola.** Antes propuse que sí; con la guía inicial, sería explicar dos veces (decisión mía, se puede revertir).
- Las ⓘ junto a un campo se quedan. La ⓘ del encabezado, donde la hay, se integra al **?**.
- Un solo archivo de contenido, indexado por pantalla. Una prueba exige que toda ruta tenga su entrada.
- Lo que la pantalla muestra según el rol o la configuración se explica solo si aplica.

Incluye lo que no entra en la guía: monedas, categorías, editar y borrar, salir del hogar, borrar la cuenta.

## 3. Guía inicial

Hojas con un punto de avance, **Seguir** y **Saltar**.

| # | Tarjeta | Qué explica | Quién la ve |
|---|---|---|---|
| 1 | Tu hogar | Inicio, Gastos, Análisis y búsqueda | Todos |
| 2 | Armá tu hogar | Miembros (también sin app), invitaciones, reparto, período y tope | Quien administra |
| 3 | Medios de pago | Quién paga y qué reparto propone: el del hogar, el de una persona o preguntar | Todos |
| 4 | Tarjetas | Cierre, vencimiento, adicionales, cuotas y período | Todos |
| 5 | Cargar un gasto | El +, monto, categoría, medio y fecha | Todos |
| 6 | A quién le toca | Común, algunas personas, personal; pagar no es deber | Todos |
| 7 | Gasto o fijo | Cuándo usar cada uno; confirmar o saltear | Todos |
| 8 | Reintegros | Plata que vuelve, vinculada o no | Todos |
| 9 | Saldos y pagos | Quién le debe a quién y cómo se confirma | Si el hogar lleva saldos |
| 10 | Antes de empezar | Privacidad, avisos, sin señal y dónde está el ? | Todos |

- Aparece una vez, al llegar a Inicio con hogar, tanto a quien lo creó como a quien fue invitado.
- Saltar o terminar la da por vista.
- Se vuelve a ver desde Configuración → Ayuda → "Ver la guía".
- "Vista" se guarda en el celular, por persona (decisión mía): sin migración; al reinstalar o cambiar de celular aparece de nuevo. En los celulares actuales aparecerá una vez al actualizar.
- Si los saldos o el rol todavía no se leyeron, espera a saberlos antes de abrirse.

## 4. "Cómo funciona"

Se revisa entero contra lo que la app hace hoy. Ya se sabe que está mal: dice que corregir un cierre no mueve las compras cargadas, y sí las mueve. Revisar también desde qué porcentaje se pone ámbar el tope.

## Orden y pruebas

Tres entregas, cada una publicable: errores, ayuda por pantalla (con la corrección de "Cómo funciona"), guía inicial.

Pruebas de componentes para: cada caso de error; volver a entrar conserva los gastos sin enviar; toda ruta tiene ayuda; la guía aparece una sola vez, respeta rol y saldos, y se repite desde Ayuda. Al final, en los dos celulares, en claro, oscuro y con letra grande.

## Queda para quien construye

La redacción de cada texto (se ajusta viendo los celulares) y la forma de los componentes.
