import { router, useLocalSearchParams } from 'expo-router';
import { PurchaseForm } from '@/features/expenses/PurchaseForm';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';

export default function CargaScreen() {
  const { refundOf } = useLocalSearchParams<{ refundOf?: string }>();
  return (
    <Screen back title={es.expenses.add}>
      <PurchaseForm onDone={() => (router.canGoBack() ? router.back() : router.replace('/'))} {...(refundOf && { refundOf })} />
    </Screen>
  );
}
