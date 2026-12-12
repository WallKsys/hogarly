import { router, useLocalSearchParams } from 'expo-router';
import { RecurringDetail } from '@/features/recurring/RecurringDetail';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';

export default function Fijo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen back title={es.recurring.tab}>
      <RecurringDetail id={id} onDone={() => (router.canGoBack() ? router.back() : router.replace('/gastos'))} />
    </Screen>
  );
}
