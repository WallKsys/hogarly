import { useState } from 'react';
import { parseDate, type LocalDate } from '@/domain/dateRule';
import { confirmStatement, setStatementDates, type Statement } from '@/features/payment-methods/statements';
import { es } from '@/i18n/es';
import { Button, ErrorText, Field, LinkButton } from '@/ui/controls';
import { useSave } from '@/ui/useSave';

const toText = (date: LocalDate) => date.split('-').reverse().join('/');

export function EditStatement({ statement, onClose }: { statement: Statement; onClose: () => void }) {
  const { id } = statement;
  // Lo no tocado sigue al resumen, por si cambia mientras está abierto; lo escrito no se pisa.
  const [closesEdit, setClosesText] = useState<string | null>(null);
  const [dueEdit, setDueText] = useState<string | null>(null);
  const closesText = closesEdit ?? toText(statement.closesOn);
  const dueText = dueEdit ?? toText(statement.dueOn);
  const confirm = useSave(confirmStatement, onClose);
  const correct = useSave(setStatementDates, onClose);
  const closesOn = parseDate(closesText);
  const dueOn = parseDate(dueText);
  const busy = confirm.isPending || correct.isPending;
  // Confirmar vale solo para las fechas guardadas: con otras escritas, se guardan esas.
  const unchanged = closesOn === statement.closesOn && dueOn === statement.dueOn;
  const crossed = (correct.error as { code?: string } | null)?.code === '23514';
  return (
    <>
      {!statement.confirmed && unchanged && <Button label={es.statements.confirm} disabled={busy} onPress={() => confirm.mutate(id)} />}
      <Field label={es.statements.closesField} value={closesText} onChangeText={setClosesText} maxLength={10} />
      <Field label={es.statements.dueField} value={dueText} onChangeText={setDueText} maxLength={10} />
      <ErrorText>{crossed ? es.statements.crossed : confirm.isError || correct.isError ? es.settings.failed : undefined}</ErrorText>
      <Button
        label={es.statements.saveDates}
        disabled={busy || !closesOn || !dueOn || dueOn <= closesOn}
        onPress={() => closesOn && dueOn && correct.mutate({ id, closesOn, dueOn })}
      />
      <LinkButton label={es.settings.cancel} onPress={onClose} />
    </>
  );
}
