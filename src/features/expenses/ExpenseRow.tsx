import { useRouter } from 'expo-router';
import type { Expense } from '@/features/expenses/api';
import { formatMoney } from '@/i18n/format';
import { CategoryBadge } from '@/ui/CategoryBadge';
import { Row } from '@/ui/controls';

/** El concepto, o la categoría si no tiene; en cuotas, cuál es. */
const expenseTitle = (e: Expense) =>
  `${e.concept ?? e.categoryName}${e.installmentCount > 1 ? ` ${e.installmentNumber}/${e.installmentCount}` : ''}`;

/** Un movimiento en una lista, en su tarjeta; tocarlo abre el gasto. */
export function ExpenseRow({ expense, category, detail, note }: { expense: Expense; category: { name: string; icon?: string | null }; detail: string; /** Quién pagó, bajo el importe. */ note?: string }) {
  const router = useRouter();
  return (
    <Row
      label={expenseTitle(expense)} detail={detail} {...(note !== undefined && { note })} amount={formatMoney(expense.amountMinor, expense.currencyCode)} positive={expense.isRefund}
      leading={<CategoryBadge category={category} />}
      onPress={() => router.push(`/gasto/${expense.purchaseId}`)}
    />
  );
}
