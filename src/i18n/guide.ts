/**
 * "Cómo funciona": por tema, qué hace la app y qué cambia según lo que se elija. Solo lo que hace hoy:
 * si cambia una regla, cambia acá.
 */
export type Topic = { id: string; title: string; paragraphs: string[] };

export const guide: readonly Topic[] = [
  {
    id: 'alcance',
    title: 'Común, algunas personas y personal',
    paragraphs: [
      'Al cargar elegís a quién le toca el gasto. Común: es del hogar y se divide según el reparto del hogar. Algunas personas: solo entre las que elijas. Personal: le toca a una sola.',
      'Quién paga y a quién le toca son cosas distintas: si pagás algo que le toca a otra persona, esa persona te lo debe.',
      'Solo lo común cuenta para el tope. Lo de algunas personas y lo personal, no.',
      'Cada medio de pago puede proponer un reparto: el del hogar, el de quien lo usa, el de una persona o preguntarte. Siempre lo podés cambiar antes de guardar.',
    ],
  },
  {
    id: 'reparto',
    title: 'Reparto del hogar',
    paragraphs: [
      'Es cómo se divide lo común: en partes iguales entre quienes participan, o en porcentajes que tienen que sumar 100. Lo cambia quien administra.',
      'Vale para los gastos nuevos. Lo ya cargado no cambia: cada gasto guarda cuánto le tocó a cada persona en ese momento.',
      'Los fijos siguen el reparto del momento, salvo que tengan uno propio. Cuando alguien sale, su parte pasa a quienes quedan.',
    ],
  },
  {
    id: 'privacidad',
    title: 'Privacidad',
    paragraphs: [
      'En Mi perfil elegís si tus gastos personales los ve el hogar o solo vos. Lo común lo ven todos.',
      'Un gasto privado lo ven quien lo cargó, quien lo pagó y a quien le toca; si alguien de ellos no usa la app, también quien responde por esa persona. Si le toca a varias y una tiene sus gastos en privado, es privado.',
      'Cambiar la opción vale para lo que cargues después. Lo anterior queda como estaba.',
      'Mientras alguien tenga sus gastos en privado, o quede guardado algún gasto privado, no aparece Para saldar todo: cada persona ve sus deudas de a dos.',
    ],
  },
  {
    id: 'saldos',
    title: 'Saldos y pagos',
    paragraphs: [
      'El saldo dice cuánto se debe hoy: lo que a cada persona le tocó de lo que pagó otra, menos los pagos confirmados. Se acumula de un período al otro, sin cierre.',
      'Todavía no cuentan las cuotas futuras, los fijos sin confirmar ni las compras de un resumen que cae en un período que no empezó.',
      'El saldo baja cuando quien cobra confirma el pago. Si el pago lo carga quien cobra, nace confirmado.',
      'Un pago salda la deuda entre dos personas, no un gasto en particular. Para cargarlo o confirmarlo hace falta señal.',
      'Quien administra puede apagar los saldos en Reparto: entonces no hay pestaña Saldos ni se cargan pagos.',
    ],
  },
  {
    id: 'tarjetas',
    title: 'Tarjetas, cuotas y resúmenes',
    paragraphs: [
      'Una compra entra en el primer resumen que cierra ese día o después. Ese resumen cuenta en un período del hogar, y ahí aparece el gasto.',
      'Las fechas de cierre y vencimiento son estimadas hasta que las confirmes. Corregir un cierre mueve las compras que quedan entre la fecha anterior y la nueva, con sus cuotas.',
      'Las cuotas, en los medios que las permiten, van una en cada resumen. Podés cargar el total o el valor de cada una, y empezar por la mitad.',
      'Si el banco pasó una compra al resumen siguiente, abrila y tocá Mover al próximo resumen.',
    ],
  },
  {
    id: 'periodos',
    title: 'Períodos',
    paragraphs: [
      'El período es el mes del hogar: empieza el día que hayan elegido, que no tiene que ser el 1. Los totales y el tope se cuentan por período.',
      'Si cambia ese día, el período en curso no se toca: el siguiente se alarga o se acorta para empalmar.',
      'Un gasto con fecha de un período anterior cambia los totales de ese período. Con tarjeta de crédito, en cambio, cuenta en el período de su resumen.',
    ],
  },
  {
    id: 'fijos',
    title: 'Gastos fijos',
    paragraphs: [
      'Un fijo es algo que se repite, como el alquiler. Se carga con el +, eligiendo Fijo. Aparece en cada período con un monto estimado, que todavía no suma a los saldos.',
      'Cuando llega, lo confirmás con el monto real o lo salteás por esa vez. Con Confirmar solo, se confirma con el estimado al llegar su día, la próxima vez que se abra la app.',
      'Borrarlo no borra los gastos que ya se cargaron.',
    ],
  },
  {
    id: 'tope',
    title: 'Tope',
    paragraphs: [
      'Es cuánto quiere gastar el hogar en común en cada período. Lo pone quien administra.',
      'Cuenta lo gastado en común. Lo de algunas personas y lo personal no entra, y los fijos sin confirmar se muestran aparte.',
      'El bloque de Inicio se pone ámbar al llegar al primer porcentaje de aviso (75 % si no lo cambiás) y rojo cuando llegás al tope. Es solo una señal: se puede seguir cargando.',
      'Los gastos comunes en otra moneda se muestran al lado, sin sumarlos.',
    ],
  },
  {
    id: 'monedas',
    title: 'Monedas',
    paragraphs: [
      'Cada gasto, pago y fijo queda en la moneda en la que se cargó. La app no convierte: los saldos y los totales van separados por moneda.',
      'La moneda predeterminada solo se sugiere al cargar. Cambiarla no toca lo anterior.',
      'Si te equivocaste de moneda, editá la compra. Con reintegros cargados no se puede: primero hay que borrarlos.',
    ],
  },
  {
    id: 'reintegros',
    title: 'Reintegros',
    paragraphs: [
      'Es plata que vuelve: una devolución o un descuento que llega después. Resta de lo gastado.',
      'Si lo vinculás a su compra, copia la categoría, el reparto y la privacidad. Si no, los elegís vos.',
      'Cuenta según su fecha, no la de la compra; con tarjeta, va al resumen que le toque. Si los reintegros superan lo que costó la compra, la app lo dice y deja guardar.',
      'Para cargar un reintegro hace falta señal.',
    ],
  },
  {
    id: 'sin-senal',
    title: 'Sin señal',
    paragraphs: [
      'Un gasto cargado sin señal queda guardado en el celular y se envía solo cuando vuelve. Si alguno no se puede guardar, queda en Sin enviar para reintentar o descartar.',
      'Lo demás necesita conexión: reintegros, pagos, editar, borrar y confirmar fijos. Si cerrás sesión con gastos sin enviar, se pierden.',
      'Para traer lo que cargaron en otros celulares, arrastrá hacia abajo en Inicio, Gastos, Saldos o Análisis. También se actualiza al volver a la app.',
    ],
  },
  {
    id: 'miembros',
    title: 'Miembros y salida',
    paragraphs: [
      'Quien administra invita por email y suma a quienes no usan la app, como hijos o abuelos. Por cada una de esas personas responde alguien registrado.',
      'Cada quien edita y borra lo que cargó. Quien administra, además, lo común y lo que cargó alguien que no usa la app.',
      'Al salir perdés el acceso en el momento; tu historial queda, y tus medios de pago y tarjetas se archivan. Antes, si respondés por alguien, hay que ponerle otra persona; y si sos la única que administra, elegís quién sigue.',
      'Para salir o borrar la cuenta, los saldos tienen que estar en cero y sin pagos por confirmar. Si no se puede, quien administra y no tiene parte en esa deuda puede sacar a esa persona; si no hay nadie así, se sale con un aviso y la deuda queda abierta.',
      'Si sale la única persona registrada, el hogar se borra con todo.',
    ],
  },
  {
    id: 'avisos',
    title: 'Avisos',
    paragraphs: [
      'La app te avisa en el celular con cada gasto común que carga otra persona y cuánto del tope llevan, cuando alguien registra, confirma o rechaza un pago tuyo y cuando cierra un resumen estimado por confirmar.',
      'A quien carga el gasto también le llega desde el primer porcentaje de aviso del tope, que se cambia en Configuración → Tope. Tocar un aviso abre directo Inicio o Saldos.',
      'Cada persona los prende o apaga en Mi perfil. Además hace falta tener activado el permiso de notificaciones en el celular.',
    ],
  },
];
