import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ExpenseDetail } from '@/features/expenses/ExpenseDetail';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';
import { InfoButton } from '@/ui/InfoButton';

export default function Gasto() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [editing, setEditing] = useState(false);
  return (
    <Screen back title={es.expenses.tab} {...(editing && { action: <InfoButton title={es.info.editPurchase} text={es.expenses.editHelp} /> })}>
      <ExpenseDetail purchaseId={id} onEditing={setEditing} onDone={() => (router.canGoBack() ? router.back() : router.replace('/gastos'))} />
    </Screen>
  );
}
