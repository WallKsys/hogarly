// El registro de errores de la app. El usuario, el tope y el vencimiento los pone la base.
// Sin `returning`: api puede escribir en la tabla pero no leerla.
import type { z } from 'zod';
import type { contract } from '@/contract/index.ts';
import type { Ctx } from '../db.ts';

export async function reportError({ tx }: Ctx, input: z.output<typeof contract.reportError.input>): Promise<null> {
  await tx`insert into private.client_errors (message, stack, screen, app_version)
           values (${input.message}, ${input.stack}, ${input.screen}, ${input.appVersion})`;
  return null;
}
