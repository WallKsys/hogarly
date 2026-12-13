# Hogarly: Inicio

Fase 4, entrega 3. Parte del diseño general (sección 9), del rediseño ("Color según el tope") y de las maquetas aprobadas.

## Para qué

Es lo primero que el dueño quiere ver al abrir (2026-12-12): **cómo vienen los gastos contra el tope**, y poder cargar o buscar un gasto o reintegro.

Se hace en dos entregas (aprobado):

1. **Resumen y tope** (este documento).
2. **Búsqueda** de gastos y reintegros en todos los períodos. Se diseña aparte.

## La pantalla

```
┌ Nuestra casa            ⚙ ┐
│ ARS 300.000,00            │
│ te quedan hasta el 24 dic │
│ ██████████████▒▒▒▒░░░░░   │  lleno: gastado · claro: fijos sin confirmar
│ Gastado …        Tope …   │
│ Fijos sin confirmar …     │
└───────────────────────────┘
  Pagos por confirmar (tarjetas, con sus botones)
  Fechas de resumen por confirmar
  Tu saldo, por persona
  Lo que viene (tres columnas)
  Últimos movimientos
```

Se quitan la lista de miembros y "Cerrar sesión" (siguen en Configuración). El botón **Cargar** sigue en la barra de abajo.

## El bloque del tope

- **Cuenta el gasto común del período en curso, en la moneda del tope.** Los reintegros restan. De una compra en cuotas, la cuota de este período.
- **Te quedan** = tope − gastado − fijos comunes sin confirmar de este período.
- **La barra** tiene dos tramos: lo gastado y, más claro, los fijos sin confirmar.
- **Arriba del número, el porcentaje consumido**, como en el boceto: "62 % del tope gastado"; pasado el tope, "Tope superado · 107 % gastado" y el número es por cuánto. Mira solo lo gastado y redondea hacia abajo. Sin tope no aparece. (Pedido al probarlo, 2026-12-12.)
- **El color del bloque mira solo lo gastado:** verde hasta el primer umbral del hogar (75 %), ámbar desde ahí y rojo desde el 100 %.
- El gasto común en **otras monedas** va en un renglón por moneda, sin sumarse.

| Caso | Qué muestra |
|---|---|
| Gastado 62 %, fijos 21 % | Verde. "Te quedan" 17 % del tope |
| Gastado 75 % justo | Ámbar |
| Gastado 100 % justo | Rojo. "Te quedan" 0 |
| Gastado 107 % | Rojo. "Te pasaste" y por cuánto; barra llena |
| Gastado 80 %, fijos 30 % | Ámbar. "Con los fijos te pasás por …" |
| Más reintegros que gastos | Verde, barra vacía; "te quedan" es más que el tope |
| Sin tope | Verde, sin barra: lo gastado. Quien administra ve "Poner tope" |
| Solo gastos en otra moneda | La barra en cero y el renglón de la otra moneda |

"Te quedan" en estos casos es el tope menos lo gastado y los fijos; nunca se muestra un número negativo, se dice "te pasaste" o "te pasás".

## Poner el tope

**Configuración → El hogar → Tope**, para administradores: monto y moneda (el selector de siempre; se sugiere la del hogar). Los umbrales quedan como están; editarlos llega con los avisos (fase 5). Para quien no administra, la fila no aparece.

## El resto

- **Pagos por confirmar:** las mismas tarjetas de Saldos, solo las que esperan a quien mira.
- **Fechas de resumen:** un resumen estimado cuyo cierre ya llegó, de un medio que quien mira puede editar. Tocarlo abre los resúmenes del medio.
- **Tu saldo:** una fila por persona, como en el boceto ("Beto te debe", "Le debés a Ana") y por moneda; tocarla abre el detalle. No aparece si el hogar no divide o si no hay deudas.
- **Lo que viene:** gasto común ya cargado en los tres períodos que siguen (cuotas y compras de un pago que caen ahí), en tres columnas con el día en que empieza cada uno e importes abreviados ("ARS 210 mil"), como en el boceto. Si no hay nada, la sección no aparece.
- **Últimos movimientos:** los cinco más recientes del período que quien mira puede ver, con quién pagó y el día ("Ana · hoy"); tocar abre el detalle. "Ver todos" lleva a Gastos.

Al abrir Inicio se generan los fijos del período, como hoy al abrir Fijos. Sin señal se ve lo último leído.

## Enfoques

| Enfoque | Qué cuesta | Decisión |
|---|---|---|
| **Calcular en el celular con lo que ya puede leer** | Nada en la base ni en `api`; la cuenta es una función pura en `src/domain` | Elegido: lo común lo ven todos, así que cada persona suma lo mismo |
| Función `cycle_summary` en la base (la del diseño general) | Migración y publicar en dos pasos | Hará falta en Análisis si "Mis gastos" necesita datos ocultos; acá no suma nada |
| Operación nueva en `api` | Publicar la función y una ida más al servidor | Descartado |

## No incluye

Búsqueda (entrega 2), Análisis, avisos, editar umbrales y quitar el tope una vez puesto (pediría tocar la base).

## Listo cuando

1. La tabla de casos tiene una prueba por fila, y los cinco hogares de prueba dan los mismos totales para cada miembro.
2. `npm run check` pasa, sin migración ni cambios en `api`, y la huella sigue siendo la del APK.
3. En el celular: poner un tope chico, ver la barra pasar de verde a ámbar y a rojo cargando gastos, y borrar lo cargado.
