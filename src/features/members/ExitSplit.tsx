import { useState } from 'react';
import type { Input } from '@/domain/api';
import { exitTakesShare, proposeExitSplit } from '@/domain/exitSplit';
import { checkSplit, formatPercent } from '@/domain/split';
import type { Household } from '@/features/members/api';
import { es } from '@/i18n/es';
import { ErrorText, Help, Label } from '@/ui/controls';
import { rowValue, SplitEditor, type SplitRow } from '@/ui/SplitEditor';
import { useOpenedVersion } from '@/ui/useOpenedVersion';

type Args = {
  household: Household;
  leaverId: string;
  /** Un administrador puede cambiar los números; los demás solo los ven. */
  editable: boolean;
  /** Mientras se sale, el cambio de versión es el propio. */
  saving: boolean;
  title: string;
};

/**
 * Cómo queda el reparto cuando alguien sale: la propuesta en proporción, editable o a la vista.
 * `split` es lo que hay que mandar (nada si solo se mira o si la salida no cambia el reparto);
 * `ready`, si se puede confirmar. Lo editado vale para la versión en la que se escribió: si
 * alguien cambia el reparto, vuelve a la propuesta nueva y lo dice.
 */
export function useExitSplit({ household, leaverId, editable, saving, title }: Args) {
  const { basis, splitVersion: version } = household;
  const [edited, setEdited] = useState<{ version: number; rows: SplitRow[] } | null>(null);
  const opened = useOpenedVersion(version);
  const stale = opened.changed && !saving ? <ErrorText>{es.errors.stale}</ErrorText> : null;
  const people = household.members.filter((m) => m.kind === 'person');
  if (!exitTakesShare(basis, people, leaverId)) return { split: undefined, ready: true, view: stale };

  const proposed: SplitRow[] = proposeExitSplit(basis, people, leaverId).map(({ memberId, value }) => ({
    id: memberId,
    label: people.find((m) => m.id === memberId)?.name ?? '',
    participates: value > 0,
    percentText: basis === 'percentage' ? formatPercent(value) : '0',
  }));
  if (!editable) {
    const view = (
      <>
        {stale}
        <Label>{title}</Label>
        {proposed.map((row) => (
          <Help key={row.id}>{basis === 'percentage' ? `${row.label}: ${row.percentText} %` : `${row.label}: ${es.split.participates}`}</Help>
        ))}
      </>
    );
    return { split: undefined, ready: true, view };
  }

  const rows = edited?.version === version ? edited.rows : proposed;
  const values = rows.map((row) => rowValue(basis, row)).filter((value) => value !== null);
  const ready = values.length === rows.length && checkSplit(basis, values).ok;
  const split: Input<'deactivateMember'>['split'] = ready
    ? { values: rows.map((row, i) => ({ memberId: row.id, value: values[i]! })), version }
    : undefined;
  const view = (
    <>
      {stale}
      <Label>{title}</Label>
      <SplitEditor
        basis={basis}
        rows={rows}
        onRowChange={(id, change) => setEdited({ version, rows: rows.map((r) => (r.id === id ? { ...r, ...change } : r)) })}
      />
    </>
  );
  return { split, ready, view };
}
