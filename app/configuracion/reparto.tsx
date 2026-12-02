import { useRouter } from 'expo-router';
import { useState } from 'react';
import { formatPercent, type SplitBasis } from '@/domain/split';
import { setHouseholdSplit } from '@/features/members/api';
import type { Member } from '@/features/members/members';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { ErrorText, Help, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { SplitEditor, type SplitRow } from '@/ui/SplitEditor';
import { useSave } from '@/ui/useSave';

const toRow = (basis: SplitBasis, m: Member): SplitRow => ({
  id: m.id,
  label: m.name,
  participates: m.weight > 0,
  percentText: basis === 'percentage' ? formatPercent(Math.round(m.weight * 100)) : '0',
});

function SplitForm({ basis: initialBasis, people }: { basis: SplitBasis; people: Member[] }) {
  const router = useRouter();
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
        onContinue={(values) => save.mutate({ basis, values: rows.map((r, i) => ({ memberId: r.id, value: values[i] ?? 0 })) })}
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
        : people.length === 1 ? <Help>{es.split.alone}</Help>
        : <SplitForm basis={query.data.basis} people={people} />}
    </Screen>
  );
}
