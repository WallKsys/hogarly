import type { Scope } from '@/domain/expenseSplit';
import type { SplitBasis } from '@/domain/split';
import { es } from '@/i18n/es';
import { Button, Chips, Help } from '@/ui/controls';
import { SheetRow } from '@/ui/Sheet';
import { SplitEditor, splitError, type SplitRow } from '@/ui/SplitEditor';

const SCOPES = [
  { value: 'common', label: es.expenses.common },
  { value: 'partial', label: es.expenses.partial },
  { value: 'personal', label: es.expenses.personal },
] as const;

type SplitChoiceProps = Parameters<typeof SplitChoice>[0];

/**
 * La fila "Reparto" y su hoja. `ok`: lo elegido alcanza para guardar. `unchanged`: al editar, todavía no
 * se tocó y queda como estaba.
 */
export function SplitSheetRow({ props, ok, unchanged = false }: { props: SplitChoiceProps; ok: boolean; unchanged?: boolean }) {
  const { scope, persons, personalId, basis, rows, onScope } = props;
  const value = unchanged ? es.expenses.splitUnchanged
    : scope === null ? es.expenses.choose
    : scope === 'common' ? es.expenses.common
    : scope === 'partial' ? es.expenses.partial
    : persons.find((p) => p.id === personalId)?.name ?? es.expenses.personal;
  const error = unchanged || ok ? undefined
    : scope === null ? es.expenses.chooseSplit
    : scope === 'partial' ? splitError(basis, rows) ?? undefined
    : es.expenses.choosePerson;
  return (
    <SheetRow tall label={es.expenses.split} value={value} error={error}>
      {(close) => (
        <>
          <SplitChoice {...props} onScope={(next) => { onScope(next); if (next === 'common') close(); }} />
          <Button label={es.expenses.done} onPress={close} />
        </>
      )}
    </SheetRow>
  );
}

/** A quién corresponde un gasto: común, algunas personas o una persona. Lo usan la carga y la edición. */
export function SplitChoice({ scope, onScope, persons, personalId, onPersonal, basis, onBasis, rows, onRow }: {
  /** `null`: todavía no se eligió. */
  scope: Scope | null;
  onScope: (scope: Scope) => void;
  persons: { id: string; name: string }[];
  personalId: string | null;
  onPersonal: (id: string) => void;
  basis: SplitBasis;
  onBasis: (basis: SplitBasis) => void;
  rows: SplitRow[];
  onRow: (id: string, change: Partial<Pick<SplitRow, 'participates' | 'percentText'>>) => void;
}) {
  return (
    <>
      <Chips<Scope> label={es.expenses.split} options={SCOPES} value={scope} onChange={onScope} />
      {scope === null && <Help>{es.expenses.chooseSplit}</Help>}
      {scope === 'common' && <Help>{es.expenses.commonDetail}</Help>}
      {scope === 'personal' && (
        <Chips label={es.expenses.forWhom} options={persons.map((p) => ({ value: p.id, label: p.name }))} value={personalId} onChange={onPersonal} />
      )}
      {scope === 'partial' && <SplitEditor basis={basis} rows={rows} onBasisChange={onBasis} onRowChange={onRow} />}
    </>
  );
}
