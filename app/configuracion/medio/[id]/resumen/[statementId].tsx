import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { EditStatement } from '@/features/payment-methods/EditStatement';
import { MethodPage } from '@/features/payment-methods/MethodPage';
import { fetchStatements, statementsKey } from '@/features/payment-methods/statements';
import { es } from '@/i18n/es';
import { Help } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';

function StatementEditor({ methodId }: { methodId: string }) {
  const router = useRouter();
  const { statementId } = useLocalSearchParams<{ statementId: string }>();
  const query = useQuery({ queryKey: statementsKey(methodId), queryFn: () => fetchStatements(methodId) });
  if (!query.data) return <QueryStatus query={query} />;
  const statement = query.data.find((s) => s.id === statementId);
  return statement ? <EditStatement statement={statement} onClose={() => router.back()} /> : <Help>{es.members.unavailable}</Help>;
}

export default function StatementScreen() {
  return <MethodPage title={es.statements.one}>{({ method }) => <StatementEditor methodId={method.id} />}</MethodPage>;
}
