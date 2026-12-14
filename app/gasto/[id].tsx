import { router, useLocalSearchParams } from 'expo-router';
import { ExpenseDetail } from '@/features/expenses/ExpenseDetail';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';
import { ScreenHelp } from '@/features/help/ScreenHelp';

export default function Gasto() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen back title={es.expenses.tab} action={<ScreenHelp id="gasto" />}>
      <ExpenseDetail purchaseId={id} onDone={() => (router.canGoBack() ? router.back() : router.replace('/gastos'))} />
    </Screen>
  );
}
