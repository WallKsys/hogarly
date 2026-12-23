import { z } from 'zod';

const localDate = z.iso.date();
/** La que se abrió (ediciones a la vez): si alguien lo cambió antes, `stale`. */
const version = z.int().min(1);
const amount = z.strictObject({ kind: z.enum(['total', 'perInstallment']), minor: z.int().positive() });
const concept = z.string().trim().max(120).nullable();
const alcance = z.enum(['this', 'following', 'all']);
/** Código ISO 4217; `api` comprueba que sea una moneda admitida. Sin ella, vale la que ya tiene (o la del hogar). */
export const currencyCode = z.string().regex(/^[A-Z]{3}$/);

/** A quién corresponde el gasto. Lo que se manda es la intención, no los montos repartidos. */
export const split = z.discriminatedUnion('scope', [
  z.strictObject({ scope: z.literal('common') }),
  z.strictObject({
    scope: z.literal('partial'),
    /** En partes iguales 1 o 0; en porcentajes, centésimas que suman 10000. */
    basis: z.enum(['equal', 'percentage']),
    parts: z.array(z.strictObject({ memberId: z.guid(), value: z.int().min(0).max(10_000) })).min(1).max(30),
  }),
  z.strictObject({ scope: z.literal('personal'), memberId: z.guid() }),
]);

export const purchases = {
  /**
   * Una compra, con sus cuotas. El id lo genera el celular: reenviarla devuelve lo mismo y no
   * duplica. Pagador: el del medio; si el medio no tiene (efectivo), `paidById` o quien carga.
   * `countsIn` es el período de la primera cuota que se carga.
   */
  createPurchase: {
    input: z.strictObject({
      id: z.guid(),
      purchasedOn: localDate,
      methodId: z.guid(),
      cardId: z.guid().nullable().optional(),
      categoryId: z.guid(),
      concept: concept.optional(),
      paidById: z.guid().optional(),
      amount,
      installments: z.strictObject({ count: z.int().min(1).max(120), first: z.int().min(1) })
        .refine((v) => v.first <= v.count).optional(),
      /** Mueve la compra al resumen siguiente al que le toca. */
      shiftStatement: z.boolean().optional(),
      /** Se cargó sin señal: se aceptan medio, tarjeta y categoría archivados mientras tanto. */
      offline: z.boolean().optional(),
      currencyCode: currencyCode.optional(),
      split,
    }),
    output: z.strictObject({
      purchaseId: z.guid(),
      version,
      countsIn: z.strictObject({ startsOn: localDate, endsOn: localDate }),
    }),
  },
  /**
   * Cambia concepto, categoría, monto o reparto de las cuotas que alcanza `scope` (esta, esa y las
   * siguientes, o todas). Medio, tarjeta y cantidad de cuotas no se cambian: se borra y se
   * vuelve a cargar. El monto se reparte entre las cuotas alcanzadas.
   */
  updatePurchase: {
    input: z.strictObject({
      purchaseId: z.guid(),
      version,
      scope: alcance,
      installmentNumber: z.int().min(1),
      changes: z.strictObject({
        concept: concept.optional(),
        categoryId: z.guid().optional(),
        amount: amount.optional(),
        split: split.optional(),
        /** De toda la compra; el monto va junto, en la moneda nueva. */
        currencyCode: currencyCode.optional(),
        /** De toda la compra (alcance `all`): mueve cada cuota al período (y resumen) que le toca. Nunca futura. */
        purchasedOn: localDate.optional(),
      }).refine((c) => Object.values(c).some((v) => v !== undefined))
        .refine((c) => c.currencyCode === undefined || c.amount !== undefined),
    }),
    output: z.strictObject({ version }),
  },
  /**
   * Un reintegro. Con `refundOf` copia categoría, reparto y visibilidad de esa compra (no se mandan);
   * sin ella, se piden como en una compra. El monto va positivo: `api` lo guarda negativo. Cuenta en
   * el período de su fecha. `paidById` es quien lo recibió.
   */
  createRefund: {
    input: z.strictObject({
      id: z.guid(),
      purchasedOn: localDate,
      methodId: z.guid(),
      cardId: z.guid().nullable().optional(),
      concept: concept.optional(),
      paidById: z.guid().optional(),
      amount: z.int().positive(),
      refundOf: z.guid().optional(),
      categoryId: z.guid().optional(),
      split: split.optional(),
      currencyCode: currencyCode.optional(),
    }).refine((v) => (v.refundOf
      ? v.categoryId === undefined && v.split === undefined
      : v.categoryId !== undefined && v.split !== undefined)),
    output: z.strictObject({
      purchaseId: z.guid(),
      version,
      countsIn: z.strictObject({ startsOn: localDate, endsOn: localDate }),
    }),
  },
  /**
   * Borrado lógico, con la hora del servidor. Borrar lo ya borrado no falla. `refunds: 'delete'`:
   * si la compra se queda sin cuotas, borra también sus reintegros (los que quien llama puede editar).
   */
  deletePurchase: {
    input: z.strictObject({
      purchaseId: z.guid(), version, scope: alcance, installmentNumber: z.int().min(1),
      refunds: z.enum(['keep', 'delete']).optional(),
    }),
    output: z.null(),
  },
  /** Solo medios con resúmenes: pasa cada cuota al resumen siguiente (o la devuelve). */
  moveToNextStatement: {
    input: z.strictObject({ purchaseId: z.guid(), version, shifted: z.boolean() }),
    output: z.strictObject({ version }),
  },
};
