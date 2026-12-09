import { ExpenseList } from '@/features/expenses/ExpenseList';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';

export default function Gastos() {
  return (
    <Screen title={es.expenses.tab}>
      <ExpenseList />
    </Screen>
  );
}
