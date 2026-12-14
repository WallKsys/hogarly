import { router, useLocalSearchParams } from 'expo-router';
import { RecurringDetail } from '@/features/recurring/RecurringDetail';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';
import { ScreenHelp } from '@/features/help/ScreenHelp';

export default function Fijo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen back title={es.recurring.tab} action={<ScreenHelp id="fijo" />}>
      <RecurringDetail id={id} onDone={() => (router.canGoBack() ? router.back() : router.replace('/gastos'))} />
    </Screen>
  );
}
