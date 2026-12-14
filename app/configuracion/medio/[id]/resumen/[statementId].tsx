import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { EditStatement } from '@/features/payment-methods/EditStatement';
import { MethodPage } from '@/features/payment-methods/MethodPage';
import { fetchStatements, statementsKey, type Statement } from '@/features/payment-methods/statements';
import { es } from '@/i18n/es';
import { ErrorText } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useOpenedVersion } from '@/ui/useOpenedVersion';
import { Gone } from '@/ui/Gone';

/** Si alguien lo cambia mientras está abierto (o guardar dio `stale`), vuelve a empezar con lo nuevo y lo dice. */
function Editor({ statement }: { statement: Statement }) {
  const router = useRouter();
  const edit = useOpenedVersion(statement.version);
  return (
    <>
      {edit.changed && <ErrorText>{es.errors.stale}</ErrorText>}
      <EditStatement key={statement.version} statement={statement} onVersion={edit.saved} onClose={() => router.back()} />
    </>
  );
}

function StatementEditor({ methodId }: { methodId: string }) {
  const { statementId } = useLocalSearchParams<{ statementId: string }>();
  const query = useQuery({ queryKey: statementsKey(methodId), queryFn: () => fetchStatements(methodId) });
  if (!query.data) return <QueryStatus query={query} />;
  const statement = query.data.find((s) => s.id === statementId);
  return statement ? <Editor key={statement.id} statement={statement} /> : <Gone>{es.members.unavailable}</Gone>;
}

export default function StatementScreen() {
  return <MethodPage help="resumen" title={es.statements.one}>{({ method }) => <StatementEditor methodId={method.id} />}</MethodPage>;
}
