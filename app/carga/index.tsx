import { router } from 'expo-router';
import { PurchaseForm } from '@/features/expenses/PurchaseForm';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';

export default function CargaScreen() {
  return (
    <Screen title={es.expenses.add}>
      <PurchaseForm onDone={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </Screen>
  );
}
