import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import type { Member } from '@/domain/permissions';
import { formatPercent, fromWeight, type SplitBasis } from '@/domain/split';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchSettlement, setSettlement, settlementKey } from '@/features/household/settlement';
import { setHouseholdSplit, type Household } from '@/features/members/api';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { Chips, ErrorText, Help, Screen, YES_NO } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { SplitEditor, type SplitRow } from '@/ui/SplitEditor';
import { useOpenedVersion } from '@/ui/useOpenedVersion';
import { useSave } from '@/ui/useSave';
import { InfoButton } from '@/ui/InfoButton';

const toRow = (basis: SplitBasis, m: Member): SplitRow => ({
  id: m.id,
  label: m.name,
  participates: m.weight > 0,
  percentText: basis === 'percentage' ? formatPercent(fromWeight(basis, m.weight)) : '0',
});

/** Guarda con la versión del reparto de sus valores: si alguien lo cambió antes, `stale`. */
type FormProps = {
  basis: SplitBasis;
  people: Member[];
  version: number;
  onSaving: (saving: boolean) => void;
  onSaved: (version: number) => void;
};

function SplitForm({ basis: initialBasis, people, version, onSaving, onSaved }: FormProps) {
  const router = useRouter();
  const [basis, setBasis] = useState(initialBasis);
  const [rows, setRows] = useState(() => people.map((m) => toRow(initialBasis, m)));
  // La versión propia se anota antes de releer: así el cambio de uno no se muestra como ajeno.
  const save = useSave(async (s: Parameters<typeof setHouseholdSplit>[0]) => {
    onSaving(true);
    try {
      onSaved((await setHouseholdSplit(s)).version);
    } catch (error) {
      onSaving(false);
      throw error;
    }
  }, () => router.back());
  return (
    <>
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

/**
 * Si alguien cambia el reparto mientras se edita (llega el aviso, o guardar dio `stale` y se
 * releyó), el formulario vuelve a empezar con los valores nuevos y su versión, y lo dice.
 */
function Split({ household }: { household: Household }) {
  const edit = useOpenedVersion(household.splitVersion);
  // Mientras se guarda, el aviso en vivo puede llegar antes que la respuesta: ese cambio es el propio.
  const [saving, setSaving] = useState(false);
  const people = household.members.filter((m) => m.kind === 'person');
  if (people.length === 1) return <Help>{es.split.alone}</Help>;
  return (
    <>
      {edit.changed && !saving && <ErrorText>{es.errors.stale}</ErrorText>}
      <SplitForm key={household.splitVersion} basis={household.basis} people={people} version={household.splitVersion} onSaving={setSaving} onSaved={edit.saved} />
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
  return (
    <Screen back title={es.split.title} action={<InfoButton title={es.info.split} text={es.settings.splitHelp} />}>
      {!query.data ? <QueryStatus query={query} />
        : !isAdmin ? <Help>{es.members.unavailable}</Help>
        : (
          <>
            <Settlement />
            <Split household={query.data} />
          </>
        )}
    </Screen>
  );
}
