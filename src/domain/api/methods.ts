import { z } from 'zod';
import { periodRule } from './household.ts';

const name = z.string().trim().min(1).max(40);
const localDate = z.iso.date();
/** La que se abrió (ediciones a la vez): si alguien lo cambió antes, `stale`. */
const version = z.int().min(1);
const splitMode = z.enum(['household_rule', 'assigned_to_member', 'ask_always']);
/** Cierre o vencimiento: una regla como la del período, o a mano. */
const statementRule = z.discriminatedUnion('kind', [...periodRule.options, z.strictObject({ kind: z.literal('manual') })]);

/** Editar lleva el id y la versión que se abrió; crear, ninguno de los dos. */
const editsWithVersion = (v: { id?: string; version?: number }) => (v.id === undefined) === (v.version === undefined);

export const methods = {
  /**
   * Crea o edita un medio. Quien no administra, solo los que paga él o alguien a su cargo (sin
   * pagador, como el efectivo, es de quien administra). Con cierre hace falta quién paga y, si
   * todavía no tiene resúmenes, la fecha del primer cierre y en qué período cae (`firstCycleOffset`,
   * de -1 a 2 respecto del de esa fecha). Cambiar las reglas vuelve a fechar los estimados; sacar
   * el cierre borra los estimados sin consumos. Un nombre repetido es `already_exists`.
   */
  savePaymentMethod: {
    input: z.strictObject({
      id: z.guid().optional(),
      version: version.optional(),
      name,
      payerId: z.guid().nullable(),
      splitMode,
      /** Con `assigned_to_member`, `null` es "quien la usa". */
      assignedId: z.guid().nullable(),
      installments: z.boolean(),
      closing: statementRule.nullable(),
      due: statementRule.nullable(),
      firstClosesOn: localDate.nullable(),
      firstCycleOffset: z.int().min(-1).max(2).nullable(),
    }).refine(editsWithVersion).refine((v) => (v.closing === null) === (v.due === null)),
    output: z.strictObject({ methodId: z.guid(), version }),
  },
  /** Crea o edita una tarjeta (quién la usa) de un medio. No cambia de medio. */
  saveCard: {
    input: z.strictObject({
      id: z.guid().optional(),
      version: version.optional(),
      methodId: z.guid(),
      holderId: z.guid(),
      label: z.string().trim().max(40).nullable().transform((label) => label || null),
      /** `null`: el del medio. */
      splitMode: splitMode.nullable(),
      assignedId: z.guid().nullable(),
    }).refine(editsWithVersion),
    output: z.strictObject({ cardId: z.guid(), version }),
  },
  /** Archiva un medio con sus tarjetas. Lo ya cargado no cambia. */
  archivePaymentMethod: {
    input: z.strictObject({ id: z.guid() }),
    output: z.null(),
  },
  archiveCard: {
    input: z.strictObject({ id: z.guid() }),
    output: z.null(),
  },
  /**
   * Deja al menos tres resúmenes por vencer, para confirmarlos o corregirlos. Quien paga, su
   * responsable o quien administra. Si ya están, no espera a nadie.
   */
  prepareStatements: {
    input: z.strictObject({ methodId: z.guid() }),
    output: z.null(),
  },
  /** Las fechas estimadas están bien. */
  confirmStatement: {
    input: z.strictObject({ id: z.guid(), version }),
    output: z.strictObject({ version }),
  },
  /**
   * Corrige las fechas (y las confirma). El cierre no puede cruzar el de otro resumen
   * (`crossed_statement`); los estimados siguientes se vuelven a fechar.
   */
  setStatementDates: {
    input: z.strictObject({ id: z.guid(), closesOn: localDate, dueOn: localDate, version })
      .refine((v) => v.dueOn > v.closesOn),
    output: z.strictObject({ version }),
  },
};
