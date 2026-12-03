// El tope común del hogar y sus umbrales: los cambia quien administra el hogar. Gana el último.
import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import type { Ctx } from '../db.ts';
import { admin } from './me.ts';

export async function setBudget({ tx }: Ctx, input: z.output<typeof contract.setBudget.input>): Promise<null> {
  const { householdId } = await admin(tx);
  const thresholds = [...input.thresholds].sort((a, b) => a - b);
  await tx`insert into public.budget_configs (household_id, amount_minor, thresholds)
           values (${householdId}, ${input.amountMinor}, ${thresholds}::smallint[])
           on conflict (household_id) do update set amount_minor = excluded.amount_minor, thresholds = excluded.thresholds`;
  return null;
}
