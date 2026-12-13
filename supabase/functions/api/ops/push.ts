// El token de avisos de este celular. Es de quien llama: la base pone el usuario desde la sesión
// (`api` no puede escribir esa columna) y no deja tocar el de otro (no_permission).
import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import type { Ctx } from '../db.ts';

export async function savePushToken({ tx, now }: Ctx, input: z.output<typeof contract.savePushToken.input>): Promise<null> {
  await tx`insert into public.push_tokens (token, platform, updated_at) values (${input.token}, ${input.platform}, ${now})
           on conflict (token) do update set platform = excluded.platform, updated_at = excluded.updated_at`;
  return null;
}

export async function deletePushToken({ tx }: Ctx, input: z.output<typeof contract.deletePushToken.input>): Promise<null> {
  await tx`delete from public.push_tokens where token = ${input.token}`;
  return null;
}
