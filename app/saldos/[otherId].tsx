import { router, useLocalSearchParams } from 'expo-router';
import { PairDetail } from '@/features/balances/PairDetail';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { LinkButton, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';

export default function Saldo() {
  const { otherId, member } = useLocalSearchParams<{ otherId: string; member?: string }>();
  const { me, query } = useMembers();
  return (
    <Screen back title={es.balances.tab}>
      {me ? <PairDetail memberId={member ?? me.id} otherId={otherId} /> : <QueryStatus query={query} />}
      <LinkButton label={es.expenses.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/saldos'))} />
    </Screen>
  );
}
