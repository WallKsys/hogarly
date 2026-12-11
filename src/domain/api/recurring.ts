import { z } from 'zod';
import { periodRule } from './household.ts';
import { split } from './purchases.ts';

const localDate = z.iso.date();
/** La que se abrió (ediciones a la vez): si alguien lo cambió antes, `stale`. */
const version = z.int().min(1);

export const recurring = {
  /**
   * Crea (sin `version`; reenviar el mismo id devuelve lo guardado) o edita (con la `version` abierta)
   * un fijo. Terminarlo es ponerle `endsOn`. Al guardar se crea la ocurrencia del período que corresponda.
   */
  saveRecurring: {
    input: z.strictObject({
      id: z.guid(),
      version: version.optional(),
      concept: z.string().trim().min(1).max(120),
      categoryId: z.guid(),
      methodId: z.guid(),
      cardId: z.guid().nullable().optional(),
      paidById: z.guid().optional(),
      /** En la unidad mínima de la moneda. */
      estimated: z.int().positive(),
      dateRule: periodRule,
      autoConfirm: z.boolean(),
      split,
      startsOn: localDate,
      endsOn: localDate.nullable().optional(),
    }).refine((v) => v.endsOn == null || v.endsOn >= v.startsOn),
    output: z.strictObject({ recurringId: z.guid(), version }),
  },
  /**
   * Convierte la ocurrencia en un gasto (con el id de la ocurrencia, así que reconfirmar no duplica).
   * `amount` por defecto es la estimación; `updateEstimate` la cambia también para las próximas.
   */
  confirmOccurrence: {
    input: z.strictObject({ occurrenceId: z.guid(), amount: z.int().positive().optional(), updateEstimate: z.boolean().optional() }),
    output: z.strictObject({
      purchaseId: z.guid(),
      version,
      countsIn: z.strictObject({ startsOn: localDate, endsOn: localDate }),
    }),
  },
  skipOccurrence: {
    input: z.strictObject({ occurrenceId: z.guid() }),
    output: z.null(),
  },
  /** Crea las ocurrencias que faltan hasta el período actual y confirma las automáticas cuyo día llegó. */
  syncRecurring: {
    input: z.strictObject({}),
    output: z.strictObject({ created: z.int().min(0), confirmed: z.int().min(0) }),
  },
};
