import { router, useLocalSearchParams } from 'expo-router';
import { ConfirmOccurrence } from '@/features/recurring/ConfirmOccurrence';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';
import { ScreenHelp } from '@/features/help/ScreenHelp';

export default function ConfirmarFijo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen back title={es.recurring.confirmTitle} action={<ScreenHelp id="confirmar-fijo" />}>
      <ConfirmOccurrence occurrenceId={id} onDone={() => (router.canGoBack() ? router.back() : router.replace('/gastos'))} />
    </Screen>
  );
}
