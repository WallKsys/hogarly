import type { Scope } from '@/domain/expenseSplit';
import type { SplitBasis } from '@/domain/split';
import { es } from '@/i18n/es';
import { Chips, Help } from '@/ui/controls';
import { SplitEditor, type SplitRow } from '@/ui/SplitEditor';

const SCOPES = [
  { value: 'common', label: es.expenses.common },
  { value: 'partial', label: es.expenses.partial },
  { value: 'personal', label: es.expenses.personal },
] as const;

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
