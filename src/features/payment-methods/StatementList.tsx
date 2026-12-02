import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { parseDate, type AnyDateRule, type LocalDate } from '@/domain/dateRule';
import { confirmStatement, fetchStatements, setStatementDates, statementsKey, upcoming, type Statement } from '@/features/payment-methods/statements';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { Button, ErrorText, Field, InfoRow, Label, LinkButton, Row } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';

const toText = (date: LocalDate) => date.split('-').reverse().join('/');

function EditStatement({ id, statement, onClose }: { id: string; statement: Statement; onClose: () => void }) {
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

export function StatementList({ methodId, closing, due, today }: { methodId: string; closing: AnyDateRule; due: AnyDateRule; today: LocalDate }) {
  const query = useQuery({ queryKey: statementsKey(methodId), queryFn: () => fetchStatements(methodId) });
  const [editing, setEditing] = useState<string | null>(null);
  if (!query.data) return <QueryStatus query={query} />;
  return (
    <>
      <Label>{es.statements.title}</Label>
      {upcoming(closing, due, query.data, today).map((statement) => {
        const { id } = statement;
        const label = es.statements.closes(formatDate(statement.closesOn), formatDate(statement.dueOn));
        const detail = statement.confirmed ? es.statements.confirmed : es.statements.estimated;
        if (id === null) return <InfoRow key={statement.closesOn} label={label} detail={detail} />;
        return editing === id
          ? <EditStatement key={id} id={id} statement={statement} onClose={() => setEditing(null)} />
          : <Row key={id} label={label} detail={detail} onPress={() => setEditing(id)} />;
      })}
    </>
  );
}
