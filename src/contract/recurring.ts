import { z } from 'zod';
import { periodRule } from './household.ts';
import { currencyCode, split } from './purchases.ts';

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
      /** Sin ella, la que ya tiene (o la del hogar). La pendiente la sigue; lo confirmado no cambia. */
      currencyCode: currencyCode.optional(),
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
    input: z.strictObject({
      occurrenceId: z.guid(), amount: z.int().positive().optional(), updateEstimate: z.boolean().optional(),
      /** La que se cobró esta vez, si no es la del fijo; el monto va junto y la estimación no se actualiza. */
      currencyCode: currencyCode.optional(),
    }).refine((v) => v.currencyCode === undefined || v.amount !== undefined),
    output: z.strictObject({
      purchaseId: z.guid(),
      version,
      countsIn: z.strictObject({ startsOn: localDate, endsOn: localDate }),
    }),
  },
  /**
   * Borrado lógico: el fijo sale de la lista y no se repite; lo pendiente se saltea y lo cargado queda.
   * Borrar uno ya borrado no hace nada.
   */
  deleteRecurring: {
    input: z.strictObject({ id: z.guid(), version }),
    output: z.null(),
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
