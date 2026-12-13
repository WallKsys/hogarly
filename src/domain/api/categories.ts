import { z } from 'zod';
import { currencyCode } from './purchases.ts';

const name = z.string().trim().min(1).max(40);

/** Categorías, tope y avisos. */
export const categories = {
  /**
   * Sin `id`, una nueva; con `id`, la cambia. `icon` sin mandar queda como está; `null` lo saca.
   * El nombre no se repite entre las activas, sin distinguir mayúsculas.
   */
  saveCategory: {
    input: z.strictObject({ id: z.guid().optional(), name, icon: z.string().trim().min(1).max(40).nullable().optional() }),
    output: z.strictObject({ categoryId: z.guid() }),
  },
  /** La hora la pone la función. Archivarla libera el nombre. */
  archiveCategory: {
    input: z.strictObject({ id: z.guid() }),
    output: z.null(),
  },
  /** El tope común por período, en la unidad mínima de la moneda, y los porcentajes que avisan. */
  setBudget: {
    input: z.strictObject({
      amountMinor: z.int().positive(),
      /** Sin ella, la que el tope ya tiene (o la del hogar). */
      currencyCode: currencyCode.optional(),
      thresholds: z.array(z.int().min(1).max(200)).min(1).max(5)
        .refine((t) => new Set(t).size === t.length, 'Umbrales repetidos'),
    }),
    output: z.null(),
  },
  /** El token de avisos de este celular, siempre para quien llama. */
  savePushToken: {
    input: z.strictObject({ token: z.string().min(1).max(1000), platform: z.enum(['ios', 'android']) }),
    output: z.null(),
  },
  /** Borra el token de avisos de este celular si pertenece a quien llama (al cerrar sesión). */
  deletePushToken: {
    input: z.strictObject({ token: z.string().min(1).max(1000) }),
    output: z.null(),
  },
};
