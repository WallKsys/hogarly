import type { Input } from '@/domain/api';
import type { LocalDate } from '@/domain/dateRule';
import type { PaymentStatus } from '@/domain/payments';
import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

export type Payment = {
  id: string;
  fromId: string;
  toId: string;
  amountMinor: number;
  /** La deuda que salda. No se edita. */
  currencyCode: string;
  paidOn: LocalDate;
  note: string | null;
  status: PaymentStatus;
  /** La que se manda al cambiarlo (ediciones a la vez). */
  version: number;
  rejectionNote: string | null;
  resolvedAt: string | null;
};

// Bajo "balances": lo que mueve un saldo relee los pagos, y quedan guardados para verlos sin señal.
export const paymentsKey = (userId: string | null) => ['balances', userId, 'payments'] as const;

/** Los pagos que ve quien llama (la RLS decide), sin los cancelados, lo más nuevo primero. */
export async function fetchPayments(): Promise<Payment[]> {
  const { data, error } = await supabase.from('settlement_payments')
    .select('id, from_member_id, to_member_id, amount_minor, currency_code, paid_on, note, status, version, rejection_note, resolved_at')
    .neq('status', 'cancelled')
    .order('paid_on', { ascending: false });
  if (error) throw error;
  return data.map((p) => ({
    id: p.id, fromId: p.from_member_id, toId: p.to_member_id, amountMinor: p.amount_minor, currencyCode: p.currency_code, paidOn: p.paid_on, note: p.note,
    status: p.status, version: p.version, rejectionNote: p.rejection_note, resolvedAt: p.resolved_at,
  }));
}

export const registerPayment = (input: Input<'registerPayment'>) => callApi('registerPayment', input);
export const updatePayment = (input: Input<'updatePayment'>) => callApi('updatePayment', input);
export const cancelPayment = (input: Input<'cancelPayment'>) => callApi('cancelPayment', input);
export const confirmPayment = (input: Input<'confirmPayment'>) => callApi('confirmPayment', input);
export const rejectPayment = (input: Input<'rejectPayment'>) => callApi('rejectPayment', input);
export const undoConfirmation = (input: Input<'undoConfirmation'>) => callApi('undoConfirmation', input);
