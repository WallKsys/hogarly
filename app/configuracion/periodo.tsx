import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { nextPeriod } from '@/domain/dateRule';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchPeriodSettings, periodKey, setPeriodRule, type PeriodSettings } from '@/features/household/period';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { DateRulePicker } from '@/ui/DateRulePicker';
import { Button, ErrorText, Help, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';
import { InfoButton } from '@/ui/InfoButton';

function PeriodForm({ settings }: { settings: PeriodSettings }) {
  const router = useRouter();
  const [rule, setRule] = useState(settings.rule);
  const save = useSave(setPeriodRule, () => router.back());
  const changed = JSON.stringify(rule) !== JSON.stringify(settings.rule);
  const next = changed ? nextPeriod(rule, settings.currentEndsOn) : null;
  return (
    <>
      <DateRulePicker value={rule} today={settings.today} onChange={setRule} />
      {next && <Help>{es.settings.transition(formatDate(next.startsOn), formatDate(next.endsOn))}</Help>}
      <ErrorText>{save.isError ? es.settings.failed : undefined}</ErrorText>
      <Button label={es.settings.save} disabled={save.isPending || !changed} onPress={() => save.mutate(rule)} />
    </>
  );
}

export default function PeriodScreen() {
  const { userId } = useSession();
  const { query, isAdmin } = useMembers();
  const settings = useQuery({ queryKey: periodKey(userId), queryFn: fetchPeriodSettings });
  return (
    <Screen back title={es.settings.period} action={<InfoButton title={es.info.period} text={es.settings.periodHelp} />}>
      {!query.data ? <QueryStatus query={query} />
        : !isAdmin ? <Help>{es.members.unavailable}</Help>
        : settings.data ? <PeriodForm settings={settings.data} />
        : <QueryStatus query={settings} />}
    </Screen>
  );
}
