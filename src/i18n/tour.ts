// La guía inicial: una tarjeta por cosa que hace falta saber para usar el hogar. Solo lo que la app hace hoy.
import type { Only } from '@/i18n/screenHelp';

export type TourCard = { id: string; title: string; paragraphs: string[]; only?: Only };

export const tour: readonly TourCard[] = [
  {
    id: 'hogar',
    title: 'Tu hogar',
    paragraphs: [
      'En Inicio ves cuánto van gastando y lo que hay para resolver. El engranaje de arriba abre Configuración.',
      'En Gastos está todo lo cargado, período por período, con la lupa para buscar. En Análisis, en qué se va la plata.',
    ],
  },
  {
    id: 'armar',
    title: 'Armá tu hogar',
    only: 'admin',
    paragraphs: [
      'En Configuración sumás a quienes no usan la app, invitás por email a los demás y elegís el reparto, cuándo empieza el período y el tope.',
      'Revisá el reparto antes de cargar: cambiarlo no toca lo ya cargado.',
    ],
  },
  {
    id: 'medios',
    title: 'Medios de pago',
    paragraphs: [
      'En Configuración → Medios de pago sumás billeteras y tarjetas. Cada una dice quién paga y qué reparto propone al cargar: el del hogar, el de quien la usa, el de una persona o preguntarte.',
      'Por ejemplo, tu tarjeta puede proponer siempre Personal.',
    ],
  },
  {
    id: 'tarjetas',
    title: 'Tarjetas de crédito',
    paragraphs: [
      'Cargás cuándo cierra y cuándo vence, y podés sumar adicionales.',
      'La compra cuenta en el período de su resumen, y las cuotas van una en cada uno. Las fechas son estimadas hasta que las confirmes o corrijas.',
    ],
  },
  {
    id: 'cargar',
    title: 'Cargar un gasto',
    paragraphs: [
      'Tocá el + en cualquier pestaña, poné el monto, la categoría y con qué pagaste. La fecha viene en hoy.',
      'Un gasto se puede cargar sin señal: se envía solo cuando vuelve.',
    ],
  },
  {
    id: 'alcance',
    title: 'A quién le toca',
    paragraphs: [
      'Común es del hogar y se divide con el reparto. Algunas personas, solo entre las que elijas. Personal, de una sola.',
      'Quién paga y a quién le toca son cosas distintas: podés cargar algo que pagaste vos y le toca a otra persona.',
    ],
  },
  {
    id: 'fijos',
    title: 'Gasto o fijo',
    paragraphs: [
      'Un gasto es algo que ya pagaste. Un fijo es algo que se repite, como el alquiler o internet: se crea con el +, eligiendo Fijo.',
      'En cada período, en Gastos → Fijos, quien lo cargó lo confirma con el monto real o marca Esta vez no. Si es común, quien administra también puede.',
    ],
  },
  {
    id: 'reintegros',
    title: 'Reintegros',
    paragraphs: [
      'Es plata que vuelve: una devolución o un descuento del banco. Se carga con el +, eligiendo Reintegro, y resta de lo gastado.',
      'Si lo vinculás a su compra, copia la categoría y el reparto.',
    ],
  },
  {
    id: 'saldos',
    title: 'Saldos y pagos',
    only: 'settlement',
    paragraphs: [
      'Si pagás algo que le toca a otra persona, te lo debe. En Saldos ves quién le debe a quién, sumando todos los períodos.',
      'Para saldar, tocá a la persona y registrá el pago. La deuda baja cuando quien cobra lo confirma.',
    ],
  },
  {
    id: 'antes',
    title: 'Antes de empezar',
    paragraphs: [
      'En Mi perfil elegís si tus gastos personales los ve el hogar o solo vos, y si te llegan avisos.',
      'El ? de cada pantalla explica lo que pide. Esta guía vuelve a verse desde Configuración → Ayuda.',
    ],
  },
];

export const cardsFor = ({ admin, settlement }: { admin: boolean; settlement: boolean }): TourCard[] =>
  tour.filter((card) => !card.only || (card.only === 'admin' ? admin : settlement));
