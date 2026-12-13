import { useRouter } from 'expo-router';
import type { Expense } from '@/features/expenses/api';
import { formatMoney } from '@/i18n/format';
import { CategoryMark } from '@/ui/CategoryMark';
import { Circle, Row } from '@/ui/controls';
import { useTheme } from '@/ui/theme';

/** Un movimiento en una lista; tocarlo abre el gasto. */
export function ExpenseRow({ expense, category, detail }: { expense: Expense; category: Parameters<typeof CategoryMark>[0]['category']; detail: string }) {
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <Row
      label={expense.concept ?? expense.categoryName} detail={detail} amount={formatMoney(expense.amountMinor, expense.currencyCode)}
      leading={<Circle><CategoryMark category={category} color={colors.accent} /></Circle>}
      onPress={() => router.push(`/gasto/${expense.purchaseId}`)}
    />
  );
}
