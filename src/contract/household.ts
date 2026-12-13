import { z } from 'zod';

const name = (max: number) => z.string().trim().min(1).max(max);
const localDate = z.iso.date();
const weight = z.number().min(0).max(100);

/** Una regla de fecha del período: nunca a mano. */
export const periodRule = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('day_of_month'), day: z.int().min(1).max(31) }),
  z.strictObject({
    kind: z.literal('week_of_month'),
    week: z.enum(['1', '2', '3', '4', 'last']),
    weekday: z.literal([1, 2, 3, 4, 5, 6, 7]),
  }),
]);

export const household = {
  /** Crear el hogar con todo lo inicial. El id lo genera la app: reenviarlo devuelve el mismo hogar. */
  createHousehold: {
    input: z.strictObject({
      id: z.guid(),
      name: name(60),
      currencyCode: z.string().regex(/^[A-Z]{3}$/),
      /** Lo decide la moneda (src/domain/currencies.ts); la función rechaza uno que no coincida. */
      currencyExponent: z.int().min(0).max(3),
      timeZone: z.string().min(1),
      periodRule,
      defaultVisibility: z.enum(['open', 'private']),
      splitBasis: z.enum(['equal', 'percentage']),
      displayName: name(40),
      myWeight: weight,
      unconnected: z.array(z.strictObject({ displayName: name(40), splitWeight: weight })),
      categories: z.array(name(40)),
      cashName: name(40),
    }),
    output: z.strictObject({ householdId: z.guid() }),
  },
  /** Datos sueltos del hogar. Se manda solo lo que cambió. */
  updateHousehold: {
    input: z.strictObject({
      name: name(60).optional(),
      /** La predeterminada: solo sugiere, no toca lo cargado. */
      currencyCode: z.string().regex(/^[A-Z]{3}$/).optional(),
      defaultVisibility: z.enum(['open', 'private']).optional(),
      settlementEnabled: z.boolean().optional(),
      cardCounting: z.enum(['purchase_date', 'closing_date', 'due_date']).optional(),
      timeZone: z.string().min(1).optional(),
    }),
    output: z.null(),
  },
  /** Cambia cuándo empieza el período: el actual y los pasados quedan, los futuros se vuelven a fechar. */
  setPeriodRule: {
    input: z.strictObject({ rule: periodRule }),
    output: z.null(),
  },
  /** El período de hoy (con el "hoy" del servidor en la zona del hogar). Si falta, lo crea. */
  currentPeriod: {
    input: z.strictObject({}),
    output: z.strictObject({ startsOn: localDate, endsOn: localDate, today: localDate }),
  },
};
