import { useState } from 'react';
import { parseDate, type LocalDate } from '@/domain/dateRule';
import { confirmStatement, setStatementDates, type Statement } from '@/features/payment-methods/statements';
import { es } from '@/i18n/es';
import { Button, ErrorText, Field, LinkButton } from '@/ui/controls';
import { useSave } from '@/ui/useSave';

const toText = (date: LocalDate) => date.split('-').reverse().join('/');

export function EditStatement({ statement, onClose }: { statement: Statement; onClose: () => void }) {
  const { id } = statement;
  const [closesText, setClosesText] = useState(toText(statement.closesOn));
  const [dueText, setDueText] = useState(toText(statement.dueOn));
  const confirm = useSave(confirmStatement, onClose);
  const correct = useSave(setStatementDates, onClose);
  const closesOn = parseDate(closesText);
  const dueOn = parseDate(dueText);
  const busy = confirm.isPending || correct.isPending;
  const crossed = (correct.error as { code?: string } | null)?.code === '23514';
  return (
    <>
      {!statement.confirmed && <Button label={es.statements.confirm} disabled={busy} onPress={() => confirm.mutate(id)} />}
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
