import { router, useLocalSearchParams } from 'expo-router';
import { ConfirmOccurrence } from '@/features/recurring/ConfirmOccurrence';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';

export default function ConfirmarFijo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen back title={es.recurring.confirmTitle}>
      <ConfirmOccurrence occurrenceId={id} onDone={() => (router.canGoBack() ? router.back() : router.replace('/gastos'))} />
    </Screen>
  );
}
