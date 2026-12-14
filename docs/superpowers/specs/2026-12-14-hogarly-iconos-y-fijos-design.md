# Acciones con iconos y dos arreglos de fijos

**Aprobado el 2026-12-14** sobre un boceto. Sin APK nuevo; hay que subir `api`.

## Para qué
Las acciones eran botones largos apilados. Pasan a una fila de iconos con su palabra debajo.

## Qué entra
- Iconos en: gasto, fijo, fijos pendientes, pagos, medio de pago, tarjeta y miembro. El botón principal de un formulario y las confirmaciones siguen siendo botones.
- El tachito siempre dice "Borrar" (también en un pago, que antes se "cancelaba": sale de la lista).
- "Saltear" pasa a "Esta vez no"; lo salteado se lee "No se cargó".
- Editar un fijo alcanza a lo pendiente del período en curso en adelante; lo viejo sin confirmar queda como estaba.
- En la lista de fijos, lo confirmado muestra lo que se pagó, no la estimación.

## Caminos considerados
Iconos con palabra (elegido) frente a solo iconos (hay que adivinar) o un menú "⋯" (esconde las acciones).
