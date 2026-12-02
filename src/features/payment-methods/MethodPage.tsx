import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import type { LocalDate } from '@/domain/dateRule';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchPeriodSettings, periodKey } from '@/features/household/period';
import { canConfirmFor, type Member } from '@/features/members/members';
import { useMembers } from '@/features/members/useMembers';
import { fetchMethods, methodsKey, type Method } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { Help, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';

type Page = { method: Method; members: Member[]; today: LocalDate; isAdmin: boolean };
type Loaded = Omit<Page, 'method'> & { methods: Method[]; me: Member };

function Loader({ children }: { children: (loaded: Loaded) => ReactNode }) {
  const { userId } = useSession();
  const { query, me, isAdmin } = useMembers();
  const methods = useQuery({ queryKey: methodsKey(userId), queryFn: fetchMethods });
  const period = useQuery({ queryKey: periodKey(userId), queryFn: fetchPeriodSettings });
  if (!query.data || !me || !methods.data || !period.data) {
    const pending = [query, methods, period].find((q) => !q.data) ?? query;
    return <Screen title={es.methods.title}><QueryStatus query={pending} /></Screen>;
  }
  return children({ methods: methods.data, me, members: query.data.members, today: period.data.today, isAdmin });
}

const unavailable = <Screen title={es.methods.title}><Help>{es.members.unavailable}</Help></Screen>;

/** El medio de la ruta, para quien puede verlo: quien administra o, salvo `adminOnly`, quien puede corregir sus fechas. */
export function MethodPage({ title, adminOnly = false, children }: {
  title?: string;
  adminOnly?: boolean;
  children: (page: Page) => ReactNode;
}) {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Loader>
      {({ methods, me, ...rest }) => {
        const method = methods.find((m) => m.id === id);
        const canConfirm = !adminOnly && method?.closing && canConfirmFor(method.payerId, me, rest.members);
        if (!method || !(rest.isAdmin || canConfirm)) return unavailable;
        return <Screen title={title ?? method.name}>{children({ method, ...rest })}</Screen>;
      }}
    </Loader>
  );
}

export function NewMethodPage({ children }: { children: (page: Omit<Page, 'method'>) => ReactNode }) {
  return <Loader>{({ methods, me, ...rest }) => rest.isAdmin ? <Screen title={es.methods.newTitle}>{children(rest)}</Screen> : unavailable}</Loader>;
}
