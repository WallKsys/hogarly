import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useSession } from '@/features/auth/SessionProvider';
import { useMembers } from '@/features/members/useMembers';
import { fetchMethods, methodsKey } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { InfoRow, LinkButton, Row, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';

export default function MethodsScreen() {
  const router = useRouter();
  const { userId } = useSession();
  const { query, isAdmin } = useMembers();
  const methods = useQuery({ queryKey: methodsKey(userId), queryFn: fetchMethods });
  if (!query.data || !methods.data) {
    return <Screen title={es.methods.title}><QueryStatus query={query.data ? methods : query} /></Screen>;
  }
  const { members } = query.data;
  const payer = (id: string | null) => es.methods.paidBy(members.find((m) => m.id === id)?.name ?? es.methods.whoLoads.toLowerCase());
  return (
    <Screen title={es.methods.title}>
      {methods.data.map((method) =>
        isAdmin ? (
          <Row key={method.id} label={method.name} detail={payer(method.payerId)} onPress={() => router.push(`/configuracion/medio/${method.id}`)} />
        ) : (
          <InfoRow key={method.id} label={method.name} detail={payer(method.payerId)} />
        ),
      )}
      {isAdmin && <LinkButton label={es.methods.add} onPress={() => router.push('/configuracion/medio/nuevo')} />}
    </Screen>
  );
}
