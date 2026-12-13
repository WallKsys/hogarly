import type { Debt } from '@/domain/transfers';
import type { LocalDate } from '@/domain/dateRule';
import { supabase } from '@/lib/supabase';

/** Con cada persona: positivo, `owedMinor` es lo que la persona mirada le debe; negativo, lo que le deben. */
export type PairBalance = { otherId: string; owedMinor: number; currencyCode: string };

/** Un renglón del detalle de un par. `amountMinor` positivo suma a lo que se debe. Los pagos pendientes no cuentan. */
export type BalanceLine = {
  kind: 'expense' | 'refund' | 'payment';
  purchaseId: string | null;
  paymentId: string | null;
  occurredOn: LocalDate;
  /** `null` si quien mira no puede ver el gasto. */
  concept: string | null;
  amountMinor: number;
  currencyCode: string;
  installmentNumber: number;
  installmentCount: number;
  pending: boolean;
};

// Todas empiezan con "balances": lo que cambia un gasto, un miembro o el hogar las relee (lib/realtime) y se guardan
// para verlas sin señal (offline/persist).
export const balancesKey = (userId: string | null, memberId: string | null) => ['balances', userId, 'pairs', memberId] as const;
export const detailKey = (userId: string | null, memberId: string, otherId: string) => ['balances', userId, 'detail', memberId, otherId] as const;
export const transfersKey = (userId: string | null) => ['balances', userId, 'transfers'] as const;
export const formerKey = (userId: string | null) => ['balances', userId, 'former'] as const;

/** Los saldos de `memberId` (alguien a cargo de quien llama) o, sin él, los de quien llama. */
export async function fetchBalances(memberId: string | null): Promise<PairBalance[]> {
  const { data, error } = await supabase.rpc('my_balances', memberId === null ? {} : { p_member: memberId });
  if (error) throw error;
  return data.map((r) => ({ otherId: r.other_member_id, owedMinor: r.owed_minor, currencyCode: r.currency_code }));
}

/** Renglón por renglón, lo que `memberId` y `otherId` se deben. */
export async function fetchDetail(memberId: string, otherId: string): Promise<BalanceLine[]> {
  const { data, error } = await supabase.rpc('balance_breakdown', { p_member: memberId, p_other: otherId });
  if (error) throw error;
  return data.map((r) => ({
    kind: r.kind as BalanceLine['kind'],
    purchaseId: r.purchase_id,
    paymentId: r.payment_id,
    occurredOn: r.occurred_on,
    concept: r.concept,
    amountMinor: r.amount_minor,
    currencyCode: r.currency_code,
    installmentNumber: r.installment_number,
    installmentCount: r.installment_count,
    pending: r.status === 'pending',
  }));
}

/** Las deudas de a pares de todo el hogar; vacías si el hogar tiene algo privado. */
export async function fetchTransfers(): Promise<(Debt & { currencyCode: string })[]> {
  const { data, error } = await supabase.rpc('household_transfers');
  if (error) throw error;
  return data.map((r) => ({ debtorId: r.debtor_id, creditorId: r.creditor_id, owedMinor: r.owed_minor, currencyCode: r.currency_code }));
}

/** Quienes ya no están en el hogar, con su responsable: sus saldos siguen hasta que se paguen. */
export type FormerMember = { id: string; name: string; guardianId: string | null };

export async function fetchFormerMembers(): Promise<FormerMember[]> {
  const { data, error } = await supabase.from('household_members').select('id, display_name, guardian_member_id').eq('status', 'inactive');
  if (error) throw error;
  return data.map((m) => ({ id: m.id, name: m.display_name, guardianId: m.guardian_member_id }));
}

/**
 * Cuántas compras entran en una consulta: van en la dirección, que tiene un largo máximo, y cada cuota es
 * una fila de las mil que la base devuelve como mucho.
 */
const PURCHASES_PER_QUERY = 50;

/** La categoría de cada compra, para su ícono; solo llegan las que quien mira puede ver. */
export async function fetchPurchaseCategories(purchaseIds: string[]): Promise<Record<string, string>> {
  const batches = Array.from({ length: Math.ceil(purchaseIds.length / PURCHASES_PER_QUERY) }, (_, i) =>
    purchaseIds.slice(i * PURCHASES_PER_QUERY, (i + 1) * PURCHASES_PER_QUERY));
  const rows = await Promise.all(batches.map(async (ids) => {
    const { data, error } = await supabase.from('transactions').select('purchase_id, category_id').in('purchase_id', ids);
    if (error) throw error;
    return data;
  }));
  return Object.fromEntries(rows.flat().map((t) => [t.purchase_id, t.category_id]));
}
