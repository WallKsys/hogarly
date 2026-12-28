import type { Expense } from '@/features/expenses/api';
import { es } from '@/i18n/es';

/** Lo que dice el renglón de abajo del nombre: categoría (si hay concepto), reparto y etiquetas. */
export function expenseDetail(e: Pick<Expense, 'concept' | 'categoryName' | 'scope' | 'isRefund' | 'visibility'>): string {
  return [
    // Sin concepto el nombre ya es la categoría.
    e.concept === null ? null : e.categoryName,
    es.expenses[e.scope],
    e.isRefund ? es.expenses.refund : null,
    e.visibility === 'private' ? es.expenses.private : null,
  ].filter(Boolean).join(' · ');
}

/** La nota bajo el importe: quién pagó, o en un reintegro quién cobró. `null` mientras no se sabe el nombre. */
export function payerNote(e: Pick<Expense, 'isRefund'>, payerName: string | null): string | undefined {
  if (payerName === null) return undefined;
  return e.isRefund ? es.expenses.refundNote(payerName) : es.expenses.paidNote(payerName);
}
