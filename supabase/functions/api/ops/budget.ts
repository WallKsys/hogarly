// El tope común del hogar y sus umbrales: los cambia quien administra el hogar. Gana el último.
import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import type { Ctx } from '../db.ts';
import { admin } from './me.ts';
import { checkCurrency } from './purchases.ts';

export async function setBudget({ tx }: Ctx, input: z.output<typeof contract.setBudget.input>): Promise<null> {
  const { householdId } = await admin(tx);
  checkCurrency(input.currencyCode);
  const thresholds = [...input.thresholds].sort((a, b) => a - b);
  // Sin moneda no se usa `excluded`: la base ya le puso la del hogar y pisaría la del tope.
  const currency = input.currencyCode ?? null;
  await tx`insert into public.budget_configs (household_id, amount_minor, thresholds, currency_code)
           values (${householdId}, ${input.amountMinor}, ${thresholds}::smallint[], ${currency})
           on conflict (household_id) do update set amount_minor = excluded.amount_minor, thresholds = excluded.thresholds,
             currency_code = coalesce(${currency}, budget_configs.currency_code)`;
  return null;
}
