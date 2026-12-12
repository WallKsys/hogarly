import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { LocalDate } from '@/domain/dateRule';
import { fetchStatements, statementsKey, upcoming } from '@/features/payment-methods/statements';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { Group, Row, SectionTitle } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';

export function StatementList({ methodId, today }: { methodId: string; today: LocalDate }) {
  const router = useRouter();
  const query = useQuery({ queryKey: statementsKey(methodId), queryFn: () => fetchStatements(methodId) });
  if (!query.data) return <QueryStatus query={query} />;
  const statements = upcoming(query.data, today);
  if (statements.length === 0) return <SectionTitle>{es.statements.title}</SectionTitle>;
  return (
    <Group title={es.statements.title}>
      {statements.map((statement) => (
        <Row
          key={statement.id}
          label={es.statements.closes(formatDate(statement.closesOn), formatDate(statement.dueOn))}
          detail={statement.confirmed ? es.statements.confirmed : es.statements.estimated}
          onPress={() => router.push(`/configuracion/medio/${methodId}/resumen/${statement.id}`)}
        />
      ))}
    </Group>
  );
}
