import { useState } from 'react';
import type { LocalDate } from '@/domain/dateRule';
import { confirmStatement, setStatementDates, type Statement } from '@/features/payment-methods/statements';
import { es } from '@/i18n/es';
import { ApiError, errorText } from '@/lib/api';
import { CalendarRow } from '@/ui/CalendarRow';
import { Button, ErrorText, LinkButton } from '@/ui/controls';
import { useSave } from '@/ui/useSave';

const isCrossed = (error: unknown) => error instanceof ApiError && error.key === 'rule' && error.data.reason === 'crossed_statement';

/** Confirma o corrige con la versión del resumen. `onVersion`: la que dejó guardar, antes de releer. */
export function EditStatement({ statement, onClose, onVersion = () => {} }: {
  statement: Statement;
  onClose: () => void;
  onVersion?: (version: number) => void;
}) {
  const { id, version } = statement;
  // Lo no tocado sigue al resumen, por si cambia mientras está abierto; lo elegido no se pisa.
  const [closesEdit, setCloses] = useState<LocalDate | null>(null);
  const [dueEdit, setDue] = useState<LocalDate | null>(null);
  const closesOn = closesEdit ?? statement.closesOn;
  const dueOn = dueEdit ?? statement.dueOn;
  const confirm = useSave(async () => onVersion((await confirmStatement({ id, version })).version), onClose);
  const correct = useSave(async (dates: { closesOn: LocalDate; dueOn: LocalDate }) =>
    onVersion((await setStatementDates({ id, version, ...dates })).version), onClose);
  const busy = confirm.isPending || correct.isPending;
  // Un solo botón: confirmar vale para las fechas guardadas; con otras elegidas, se guardan esas.
  const unchanged = closesOn === statement.closesOn && dueOn === statement.dueOn;
  // Unas fechas guardadas que no valen tampoco se confirman: se ve Guardar, apagado.
  const asSaved = unchanged && dueOn > closesOn;
  const error = confirm.error ?? correct.error;
  return (
    <>
      {!statement.confirmed && asSaved && <Button label={es.statements.confirm} disabled={busy} onPress={() => confirm.mutate()} />}
      <CalendarRow label={es.statements.closesField} value={closesOn} onChange={setCloses} />
      <CalendarRow label={es.statements.dueField} value={dueOn} onChange={setDue} />
      <ErrorText>{dueOn <= closesOn ? es.statements.dueBeforeClose : isCrossed(error) ? es.statements.crossed : errorText(error)}</ErrorText>
      {!asSaved && (
        <Button
          label={es.statements.saveDates}
          disabled={busy || dueOn <= closesOn}
          onPress={() => correct.mutate({ closesOn, dueOn })}
        />
      )}
      <LinkButton label={es.settings.cancel} onPress={onClose} />
    </>
  );
}
