import { useRouter } from 'expo-router';
import { todayIn } from '@/domain/dateRule';
import { deviceTimeZone, useOnboardingForm } from '@/features/household/OnboardingForm';
import { es } from '@/i18n/es';
import { DateRulePicker } from '@/ui/DateRulePicker';
import { Button, Help, Screen } from '@/ui/controls';
import { ScreenHelp } from '@/features/help/ScreenHelp';

export default function PeriodStep() {
  const router = useRouter();
  const { form, update } = useOnboardingForm();
  return (
    <Screen back title={es.onboarding.periodTitle} action={<ScreenHelp id="crear-periodo" />}>
      <Help>{es.onboarding.periodHelp}</Help>
      <DateRulePicker value={form.periodRule} today={todayIn(deviceTimeZone(), new Date())} onChange={(periodRule) => update({ periodRule })} />
      <Button label={es.onboarding.next} onPress={() => router.push('/miembros')} />
    </Screen>
  );
}
