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
import type { ScreenId } from '@/i18n/screenHelp';
import { Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { Gone } from '@/ui/Gone';
import { ScreenHelp } from '@/features/help/ScreenHelp';

type Base = { members: Member[]; me: Member; today: LocalDate };
type Page = Base & { method: Method };

const pending = (query: UseQueryResult, help: ScreenId) => <Screen back action={<ScreenHelp id={help} />} title={es.methods.title}><QueryStatus query={query} /></Screen>;
const unavailable = (help: ScreenId) => <Screen back action={<ScreenHelp id={help} />} title={es.methods.title}><Gone>{es.members.unavailable}</Gone></Screen>;

/** Lo que necesita cualquier pantalla de medios: quién es quién y la fecha de hoy. */
function BaseLoader({ help, children }: { help: ScreenId; children: (base: Base) => ReactNode }) {
  const { userId } = useSession();
  const { query, me } = useMembers();
  const period = useQuery({ queryKey: periodKey(userId), queryFn: fetchPeriodSettings });
  if (!query.data || !me) return pending(query, help);
  if (!period.data) return pending(period, help);
  return children({ members: query.data.members, me, today: period.data.today });
}

function MethodLoader({ base, help, children }: { base: Base; help: ScreenId; children: (page: Page) => ReactNode }) {
  const { userId } = useSession();
  const { id } = useLocalSearchParams<{ id: string }>();
  const methods = useQuery({ queryKey: methodsKey(userId), queryFn: fetchMethods });
  if (!methods.data) return pending(methods, help);
  const method = methods.data.find((m) => m.id === id);
  if (!method || !canManage(method.payerId, base.me, base.members)) return unavailable(help);
  return children({ ...base, method });
}

/** El medio de la ruta, para quien puede administrarlo. */
export function MethodPage({ help, title, children }: { help: ScreenId; title?: string; children: (page: Page) => ReactNode }) {
  return (
    <BaseLoader help={help}>
      {(base) => (
        <MethodLoader base={base} help={help}>
          {(page) => <Screen back action={<ScreenHelp id={help} />} title={title ?? page.method.name}>{children(page)}</Screen>}
        </MethodLoader>
      )}
    </BaseLoader>
  );
}

/** Crear un medio no depende de la lista de medios. */
export function NewMethodPage({ children }: { children: (base: Base) => ReactNode }) {
  return <BaseLoader help="medio-nuevo">{(base) => <Screen back action={<ScreenHelp id="medio-nuevo" />} title={es.methods.newTitle}>{children(base)}</Screen>}</BaseLoader>;
}
