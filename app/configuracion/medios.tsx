import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { methodKind } from '@/domain/methodKind';
import { canManage } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { useMembers } from '@/features/members/useMembers';
import { fetchMethods, methodsKey, type Method } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { Circle, Group, Help, InfoRow, LinkButton, Row, Screen } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { QueryStatus } from '@/ui/QueryStatus';
import { useTheme } from '@/ui/theme';
import { ScreenHelp } from '@/features/help/ScreenHelp';

export default function MethodsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { userId } = useSession();
  const { query, me, isAdmin } = useMembers();
  const methods = useQuery({ queryKey: methodsKey(userId), queryFn: fetchMethods });
  if (!query.data || !me || !methods.data) {
    return <Screen back title={es.methods.title} action={<ScreenHelp id="medios" />}><QueryStatus query={query.data ? methods : query} /></Screen>;
  }
  const { members } = query.data;
  const payer = (id: string | null) => es.methods.paidBy(members.find((m) => m.id === id)?.name ?? es.methods.whoLoads);
  const detail = (method: Method) => {
    const mine = method.cards.filter((c) => c.holderId === me.id).map((c) => c.label ?? es.methods.unnamedCard);
    return mine.length > 0 ? `${payer(method.payerId)} · ${es.methods.yourCards(mine)}` : payer(method.payerId);
  };
  const mark = (method: Method) => (
    <Circle><Icon name={methodKind(method) === 'cash' ? 'cash' : 'credit-card-outline'} color={colors.accent} /></Circle>
  );
  return (
    <Screen back title={es.methods.title} action={<ScreenHelp id="medios" />}>
      {methods.data.length > 0 && (
        <Group>
          {methods.data.map((method) =>
            canManage(method.payerId, me, members) ? (
              <Row key={method.id} label={method.name} detail={detail(method)} leading={mark(method)} onPress={() => router.push(`/configuracion/medio/${method.id}`)} />
            ) : (
              <InfoRow key={method.id} label={method.name} detail={detail(method)} leading={mark(method)} />
            ),
          )}
        </Group>
      )}
      {!isAdmin && <Help>{es.methods.ownOnly}</Help>}
      <LinkButton label={es.methods.add} onPress={() => router.push('/configuracion/medio/nuevo')} />
    </Screen>
  );
}
