import { useLocalSearchParams } from 'expo-router';
import { PairDetail } from '@/features/balances/PairDetail';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { ScreenHelp } from '@/features/help/ScreenHelp';

export default function Saldo() {
  const { otherId, member } = useLocalSearchParams<{ otherId: string; member?: string }>();
  const { me, query } = useMembers();
  // El detalle arma su pantalla: el bloque de arriba lleva el saldo.
  if (me) return <PairDetail memberId={member ?? me.id} otherId={otherId} />;
  return (
    <Screen back title={es.balances.tab} action={<ScreenHelp id="saldo-detalle" />}>
      <QueryStatus query={query} />
    </Screen>
  );
}
