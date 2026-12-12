import { z } from 'zod';
import { currencyCode } from './purchases.ts';

const localDate = z.iso.date();
/** La que se abrió (ediciones a la vez): si alguien lo cambió antes, `stale`. */
const version = z.int().min(1);
const note = z.string().trim().max(200);
/** En la unidad mínima de la moneda. */
const amount = z.int().positive();
const change = z.strictObject({ paymentId: z.guid(), version });
const changed = z.strictObject({ version });

export const payments = {
  /**
   * Registra un pago de `fromId` a `toId`. Del lado de quien paga queda por confirmar; si lo carga quien cobra, nace
   * confirmado. Reenviar el mismo id devuelve lo guardado.
   */
  registerPayment: {
    input: z.strictObject({
      id: z.guid(), fromId: z.guid(), toId: z.guid(), amount, paidOn: localDate, note: note.optional(),
      /** La deuda que salda; sin ella, la del hogar. No se edita: se cancela y se vuelve a registrar. */
      currencyCode: currencyCode.optional(),
    })
      .refine((v) => v.fromId !== v.toId),
    output: z.strictObject({ paymentId: z.guid(), version, status: z.enum(['pending', 'confirmed', 'rejected', 'cancelled']) }),
  },
  updatePayment: { input: z.strictObject({ paymentId: z.guid(), version, amount, paidOn: localDate, note: note.nullable().optional() }), output: changed },
  cancelPayment: { input: change, output: changed },
  confirmPayment: { input: change, output: changed },
  rejectPayment: { input: z.strictObject({ paymentId: z.guid(), version, note: note.min(1) }), output: changed },
  undoConfirmation: { input: change, output: changed },
};
