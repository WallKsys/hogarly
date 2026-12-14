import { router, useLocalSearchParams } from 'expo-router';
import { PurchaseForm } from '@/features/expenses/PurchaseForm';
import { RecurringForm } from '@/features/recurring/RecurringForm';

export default function CargaScreen() {
  const { refundOf, tipo } = useLocalSearchParams<{ refundOf?: string; tipo?: 'fijo' }>();
  const done = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <PurchaseForm
      onDone={done}
      recurring={<RecurringForm onDone={done} />}
      {...(tipo === 'fijo' && { start: 'recurring' as const })}
      {...(refundOf && { refundOf })}
    />
  );
}
