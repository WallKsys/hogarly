// Contrato de la función `api`: la entrada y la salida de cada operación. Lo usan la app y la
// función (Deno), por eso los imports llevan la extensión.
import type { z } from 'zod';
import { categories } from './categories.ts';
import { diagnostics } from './diagnostics.ts';
import { household } from './household.ts';
import { invitations } from './invitations.ts';
import { members } from './members.ts';
import { methods } from './methods.ts';
import { payments } from './payments.ts';
import { profile } from './profile.ts';
import { purchases } from './purchases.ts';
import { recurring } from './recurring.ts';

export const contract = {
  ...profile,
  ...household,
  ...members,
  ...invitations,
  ...methods,
  ...categories,
  ...purchases,
  ...recurring,
  ...payments,
  ...diagnostics,
} satisfies { [op: string]: { input: z.ZodType; output: z.ZodType } };

export type Op = keyof typeof contract;
export type Input<O extends Op> = z.input<(typeof contract)[O]['input']>;
export type Output<O extends Op> = z.output<(typeof contract)[O]['output']>;
