import { useState } from 'react';
import { nextOccurrence, type AnyDateRule, type LocalDate } from '@/domain/dateRule';
import { methodKind, type MethodKind } from '@/domain/methodKind';
import { payersFor, type Member } from '@/domain/permissions';
import { saveMethod, type Method, type MethodDraft } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { CalendarRow } from '@/ui/CalendarRow';
import { Button, Chips, ErrorText, Field, Help, YES_NO } from '@/ui/controls';
import { StatementRulePicker } from '@/ui/DateRulePicker';
import { useSave } from '@/ui/useSave';

const KINDS = (['cash', 'debit', 'credit'] as const).map((value) => ({ value, label: es.methods.kinds[value] }));
type Split = 'household_rule' | 'who_uses' | 'one_person' | 'ask_always';
const SPLITS: { value: Split; label: string }[] = [
  { value: 'household_rule', label: es.methods.householdRule },
  { value: 'who_uses', label: es.methods.whoUses },
  { value: 'one_person', label: es.methods.assigned },
  { value: 'ask_always', label: es.methods.askAlways },
];
const OFFSETS = [
  { value: 0, label: es.methods.samePeriod },
  { value: 1, label: es.methods.nextPeriod },
];
const asOptions = (members: Member[]) => members.map((m) => ({ value: m.id, label: m.name }));

type Form = {
  kind: MethodKind | null;
  name: string;
  payerId: string | null;
  split: Split;
  assignedId: string | null;
  /** `null`: lo habitual para lo que es. */
  installments: boolean | null;
  closing: AnyDateRule | null;
  due: AnyDateRule | null;
  /** El primer cierre cuando la regla es "a mano". */
  first: LocalDate | null;
  offset: number;
};

function toSplit(method: Method | null): Split {
  if (!method) return 'household_rule';
  if (method.splitMode !== 'assigned_to_member') return method.splitMode;
  return method.assignedId ? 'one_person' : 'who_uses';
}

function toForm(method: Method | null, payers: Member[]): Form {
  const kind = method && methodKind(method);
  return {
    kind,
    name: method?.name ?? '',
    payerId: method?.payerId ?? (payers.length === 1 ? payers[0]!.id : null),
    split: toSplit(method),
    assignedId: method?.assignedId ?? null,
    installments: method && kind !== 'cash' ? method.installments : null,
    closing: method?.closing ?? null,
    due: method?.due ?? null,
    first: null,
    offset: 0,
  };
}

/** `onVersion`: la versión que dejó guardar, antes de releer (ver useOpenedVersion). */
export function MethodForm({ method, members, me, today, onSaved, onVersion = () => {} }: {
  method: Method | null;
  members: Member[];
  me: Member;
  today: LocalDate;
  onSaved: (id: string) => void;
  onVersion?: (version: number) => void;
}) {
  const payers = payersFor(me, members);
  // El efectivo no tiene pagador y lo usan todos: es de quien administra.
  const kinds = me.role === 'admin' ? KINDS : KINDS.filter((k) => k.value !== 'cash');
  const [form, setForm] = useState(() => toForm(method, payers));
  const update = (change: Partial<Form>) => setForm((current) => ({ ...current, ...change }));
  const save = useSave(async (draft: MethodDraft) => {
    const { methodId, version } = await saveMethod(draft);
    onVersion(version);
    return methodId;
  }, onSaved);

  const { kind } = form;
  const people = members.filter((m) => m.kind === 'person');
  // Lo que no corresponde a lo que es no se guarda, aunque se haya elegido antes.
  const payer = kind === 'cash' ? undefined : payers.find((m) => m.id === form.payerId);
  const closing = kind === 'credit' ? form.closing : null;
  const due = kind === 'credit' ? form.due : null;
  const assigned = form.split === 'one_person' ? people.find((m) => m.id === form.assignedId) : undefined;
  const installments = kind === 'cash' ? method?.installments ?? false : form.installments ?? kind === 'credit';
  const asksFirst = closing !== null && !method?.hasStatements;
  const firstClosesOn = !closing ? null : closing.kind === 'manual' ? form.first : nextOccurrence(closing, today);
  const firstIsPast = asksFirst && firstClosesOn !== null && firstClosesOn < today;
  const ready = form.name.trim() !== ''
    && (kind === 'cash' || payer !== undefined)
    && (kind !== 'credit' || (closing !== null && due !== null))
    && (form.split !== 'one_person' || assigned !== undefined)
    && (!asksFirst || (firstClosesOn !== null && !firstIsPast));

  return (
    <>
      <Chips<MethodKind> label={es.methods.kind} options={kinds} value={kind} onChange={(value) => update({ kind: value })} />
      {kind && (
        <>
          {method?.closing && kind !== 'credit' && <Help>{es.methods.losesStatements}</Help>}
          <Field label={es.methods.name} value={form.name} onChangeText={(name) => update({ name })} maxLength={40} />
          {kind !== 'cash' && (
            <Chips
              label={kind === 'credit' ? es.methods.statementPayer : es.methods.payer}
              options={asOptions(payers)}
              value={payer?.id ?? null}
              onChange={(payerId) => update({ payerId })}
            />
          )}
          <Chips<Split> label={es.methods.split} options={SPLITS} value={form.split} onChange={(split) => update({ split })} />
          {form.split === 'one_person' && (
            <Chips label={es.methods.assignedTo} options={asOptions(people)} value={assigned?.id ?? null} onChange={(assignedId) => update({ assignedId })} />
          )}
          {kind !== 'cash' && (
            <Chips
              label={es.methods.installments}
              options={YES_NO}
              value={installments ? 'on' : 'off'}
              onChange={(value) => update({ installments: value === 'on' })}
            />
          )}
          {kind === 'credit' && (
            <>
              <StatementRulePicker label={es.methods.closes} value={closing} today={today} onChange={(rule) => update({ closing: rule })} />
              {asksFirst && closing?.kind === 'manual' && (
                <CalendarRow label={es.methods.firstClosing} value={form.first} minimum={today} onChange={(first) => update({ first })} />
              )}
              <ErrorText>{firstIsPast ? es.methods.firstClosingPast : undefined}</ErrorText>
              <StatementRulePicker label={es.methods.due} value={due} today={today} onChange={(rule) => update({ due: rule })} />
              {asksFirst && <Chips label={es.methods.firstPeriod} options={OFFSETS} value={form.offset} onChange={(offset) => update({ offset })} />}
            </>
          )}
          <ErrorText>{errorText(save.error)}</ErrorText>
          <Button
            label={es.settings.save}
            disabled={save.isPending || !ready}
            onPress={() => save.mutate({
              id: method?.id ?? null,
              version: method?.version ?? null,
              name: form.name,
              payerId: payer?.id ?? null,
              splitMode: form.split === 'who_uses' || form.split === 'one_person' ? 'assigned_to_member' : form.split,
              assignedId: assigned?.id ?? null,
              installments,
              closing,
              due,
              firstClosesOn: asksFirst ? firstClosesOn : null,
              firstCycleOffset: asksFirst ? form.offset : null,
            })}
          />
        </>
      )}
    </>
  );
}
