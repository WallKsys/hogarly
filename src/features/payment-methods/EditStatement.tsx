import { useState } from 'react';
import { parseDate, type LocalDate } from '@/domain/dateRule';
import { confirmStatement, setStatementDates, type Statement } from '@/features/payment-methods/statements';
import { es } from '@/i18n/es';
import { ApiError, errorText } from '@/lib/api';
import { Button, ErrorText, Field, LinkButton } from '@/ui/controls';
import { useSave } from '@/ui/useSave';

const toText = (date: LocalDate) => date.split('-').reverse().join('/');

const isCrossed = (error: unknown) => error instanceof ApiError && error.key === 'rule' && error.data.reason === 'crossed_statement';

/** Confirma o corrige con la versión del resumen. `onVersion`: la que dejó guardar, antes de releer. */
export function EditStatement({ statement, onClose, onVersion = () => {} }: {
  statement: Statement;
  onClose: () => void;
  onVersion?: (version: number) => void;
}) {
  const { id, version } = statement;
  // Lo no tocado sigue al resumen, por si cambia mientras está abierto; lo escrito no se pisa.
  const [closesEdit, setClosesText] = useState<string | null>(null);
  const [dueEdit, setDueText] = useState<string | null>(null);
  const closesText = closesEdit ?? toText(statement.closesOn);
  const dueText = dueEdit ?? toText(statement.dueOn);
  const confirm = useSave(async () => onVersion((await confirmStatement({ id, version })).version), onClose);
  const correct = useSave(async (dates: { closesOn: LocalDate; dueOn: LocalDate }) =>
    onVersion((await setStatementDates({ id, version, ...dates })).version), onClose);
  const closesOn = parseDate(closesText);
  const dueOn = parseDate(dueText);
  const busy = confirm.isPending || correct.isPending;
  // Confirmar vale solo para las fechas guardadas: con otras escritas, se guardan esas.
  const unchanged = closesOn === statement.closesOn && dueOn === statement.dueOn;
  const error = confirm.error ?? correct.error;
  return (
    <>
      {!statement.confirmed && unchanged && <Button label={es.statements.confirm} disabled={busy} onPress={() => confirm.mutate()} />}
      <Field label={es.statements.closesField} value={closesText} onChangeText={setClosesText} maxLength={10} />
      <Field label={es.statements.dueField} value={dueText} onChangeText={setDueText} maxLength={10} />
      <ErrorText>{isCrossed(error) ? es.statements.crossed : errorText(error)}</ErrorText>
      <Button
        label={es.statements.saveDates}
        disabled={busy || !closesOn || !dueOn || dueOn <= closesOn}
        onPress={() => closesOn && dueOn && correct.mutate({ closesOn, dueOn })}
      />
      <LinkButton label={es.settings.cancel} onPress={onClose} />
    </>
  );
}
