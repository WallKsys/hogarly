import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import type { Member } from '@/domain/permissions';
import { formatPercent, fromWeight, type SplitBasis } from '@/domain/split';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchSettlement, setSettlement, settlementKey } from '@/features/household/settlement';
import { setHouseholdSplit } from '@/features/members/api';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { Chips, ErrorText, Help, Screen, YES_NO } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { SplitEditor, type SplitRow } from '@/ui/SplitEditor';
import { useSave } from '@/ui/useSave';

const toRow = (basis: SplitBasis, m: Member): SplitRow => ({
  id: m.id,
  label: m.name,
  participates: m.weight > 0,
  percentText: basis === 'percentage' ? formatPercent(fromWeight(basis, m.weight)) : '0',
});

/** Guarda con la versión del reparto que se abrió: si alguien lo cambió antes, `stale`. */
function SplitForm({ basis: initialBasis, people, version: openedVersion }: { basis: SplitBasis; people: Member[]; version: number }) {
  const router = useRouter();
  const [version] = useState(openedVersion);
  const [basis, setBasis] = useState(initialBasis);
  const [rows, setRows] = useState(() => people.map((m) => toRow(initialBasis, m)));
  const save = useSave(setHouseholdSplit, () => router.back());
  return (
    <>
      <Help>{es.settings.splitHelp}</Help>
      <SplitEditor
        basis={basis}
        rows={rows}
        busy={save.isPending}
        continueLabel={es.settings.save}
        onBasisChange={setBasis}
        onRowChange={(id, change) => setRows((current) => current.map((r) => (r.id === id ? { ...r, ...change } : r)))}
        onContinue={(values) => save.mutate({ basis, values: rows.map((r, i) => ({ memberId: r.id, value: values[i] ?? 0 })), version })}
      />
      <ErrorText>{errorText(save.error)}</ErrorText>
    </>
  );
}

function Settlement() {
  const { userId } = useSession();
  const query = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement });
  const save = useSave(setSettlement);
  if (query.data === undefined) return <QueryStatus query={query} />;
  const enabled = save.isPending ? save.variables : query.data;
  return (
    <>
      <Chips
        label={es.settings.settlement}
        options={YES_NO}
        value={enabled ? 'on' : 'off'}
        onChange={(value) => !save.isPending && (value === 'on') !== enabled && save.mutate(value === 'on')}
      />
      <ErrorText>{save.isError ? es.settings.failed : undefined}</ErrorText>
    </>
  );
}

export default function SplitScreen() {
  const { query, isAdmin } = useMembers();
  const people = query.data?.members.filter((m) => m.kind === 'person') ?? [];
  return (
    <Screen title={es.split.title}>
      {!query.data ? <QueryStatus query={query} />
        : !isAdmin ? <Help>{es.members.unavailable}</Help>
        : (
          <>
            <Settlement />
            {people.length === 1 ? <Help>{es.split.alone}</Help> : <SplitForm basis={query.data.basis} people={people} version={query.data.splitVersion} />}
          </>
        )}
    </Screen>
  );
}
