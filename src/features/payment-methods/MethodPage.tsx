import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import type { LocalDate } from '@/domain/dateRule';
import { canManage, type Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchPeriodSettings, periodKey } from '@/features/household/period';
import { useMembers } from '@/features/members/useMembers';
import { fetchMethods, methodsKey, type Method } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { Gone } from '@/ui/Gone';

type Base = { members: Member[]; me: Member; today: LocalDate };
type Page = Base & { method: Method };

const pending = (query: UseQueryResult) => <Screen back title={es.methods.title}><QueryStatus query={query} /></Screen>;
const unavailable = <Screen back title={es.methods.title}><Gone>{es.members.unavailable}</Gone></Screen>;

/** Lo que necesita cualquier pantalla de medios: quién es quién y la fecha de hoy. */
function BaseLoader({ children }: { children: (base: Base) => ReactNode }) {
  const { userId } = useSession();
  const { query, me } = useMembers();
  const period = useQuery({ queryKey: periodKey(userId), queryFn: fetchPeriodSettings });
  if (!query.data || !me) return pending(query);
  if (!period.data) return pending(period);
  return children({ members: query.data.members, me, today: period.data.today });
}

function MethodLoader({ base, children }: { base: Base; children: (page: Page) => ReactNode }) {
  const { userId } = useSession();
  const { id } = useLocalSearchParams<{ id: string }>();
  const methods = useQuery({ queryKey: methodsKey(userId), queryFn: fetchMethods });
  if (!methods.data) return pending(methods);
  const method = methods.data.find((m) => m.id === id);
  if (!method || !canManage(method.payerId, base.me, base.members)) return unavailable;
  return children({ ...base, method });
}

/** El medio de la ruta, para quien puede administrarlo. */
export function MethodPage({ title, children }: { title?: string; children: (page: Page) => ReactNode }) {
  return (
    <BaseLoader>
      {(base) => (
        <MethodLoader base={base}>
          {(page) => <Screen back title={title ?? page.method.name}>{children(page)}</Screen>}
        </MethodLoader>
      )}
    </BaseLoader>
  );
}

/** Crear un medio no depende de la lista de medios. */
export function NewMethodPage({ children }: { children: (base: Base) => ReactNode }) {
  return <BaseLoader>{(base) => <Screen back title={es.methods.newTitle}>{children(base)}</Screen>}</BaseLoader>;
}
