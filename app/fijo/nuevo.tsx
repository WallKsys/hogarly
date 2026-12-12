import { router } from 'expo-router';
import { RecurringForm } from '@/features/recurring/RecurringForm';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';

export default function NuevoFijo() {
  return (
    <Screen back title={es.recurring.add}>
      <RecurringForm onDone={() => (router.canGoBack() ? router.back() : router.replace('/gastos'))} />
    </Screen>
  );
}
