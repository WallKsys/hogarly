import { router, useLocalSearchParams } from 'expo-router';
import { PurchaseForm } from '@/features/expenses/PurchaseForm';
import { es } from '@/i18n/es';

export default function CargaScreen() {
  const { refundOf } = useLocalSearchParams<{ refundOf?: string }>();
  return (
    <PurchaseForm
      title={es.expenses.add}
      onDone={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      {...(refundOf && { refundOf })}
    />
  );
}
