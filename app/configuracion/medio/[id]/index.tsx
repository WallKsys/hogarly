import { useRouter } from 'expo-router';
import { useState } from 'react';
import type { Member } from '@/domain/permissions';
import { archiveMethod, type Method } from '@/features/payment-methods/api';
import { MethodPage } from '@/features/payment-methods/MethodPage';
import { StatementList } from '@/features/payment-methods/StatementList';
import { es } from '@/i18n/es';
import { Button, Empty, ErrorText, Group, Help, LinkButton, Row, SectionTitle } from '@/ui/controls';
import { Action, ActionBar } from '@/ui/ActionBar';
import { useSave } from '@/ui/useSave';
import { InfoButton } from '@/ui/InfoButton';

const nameOf = (members: Member[], id: string | null) => members.find((m) => m.id === id)?.name;

function splitText(method: Method, members: Member[]): string {
  if (method.splitMode === 'household_rule') return es.methods.householdRule;
  if (method.splitMode === 'ask_always') return es.methods.askAlways;
  return nameOf(members, method.assignedId) ?? es.methods.whoUses;
}

function Data({ method, members }: { method: Method; members: Member[] }) {
  const router = useRouter();
  const payer = es.methods.paidBy(nameOf(members, method.payerId) ?? es.methods.whoLoads);
  return (
    <Row
      label={es.methods.data}
      detail={`${payer} · ${splitText(method, members)}`}
      onPress={() => router.push(`/configuracion/medio/${method.id}/datos`)}
    />
  );
}

function Cards({ method, members }: { method: Method; members: Member[] }) {
  const router = useRouter();
  // Sin pagador fijo, como el efectivo, no hay tarjetas. Las que hayan quedado se pueden archivar.
  const canAdd = method.payerId !== null;
  if (!canAdd && method.cards.length === 0) return null;
  const open = (cardId: string) => router.push(`/configuracion/medio/${method.id}/tarjeta/${cardId}`);
  const info = canAdd ? { info: <InfoButton title={es.info.extraCards} text={method.closing ? es.methods.extraHelp : es.methods.extraHelpDebit} /> } : {};
  if (method.cards.length === 0) {
    return (
      <>
        <SectionTitle {...info}>{es.methods.cards}</SectionTitle>
        <Empty>{es.methods.noCards}</Empty>
      </>
    );
  }
  return (
    <Group title={es.methods.cards} {...info}>
      {method.cards.map((card) => (
        <Row key={card.id} label={card.label ?? es.methods.unnamedCard} detail={nameOf(members, card.holderId)} onPress={() => open(card.id)} />
      ))}
    </Group>
  );
}

/** Lo que se puede hacer con el medio, en una sola fila. */
function Actions({ method }: { method: Method }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const archive = useSave(archiveMethod, () => router.back());
  if (!asking) {
    return (
      <ActionBar>
        {method.payerId !== null && (
          <Action
            icon="credit-card-plus-outline" label={es.actions.addCard} name={es.methods.addCard}
            onPress={() => router.push(`/configuracion/medio/${method.id}/tarjeta/nueva`)}
          />
        )}
        <Action icon="archive-outline" label={es.actions.archive} name={es.methods.archive} onPress={() => setAsking(true)} />
      </ActionBar>
    );
  }
  return (
    <>
      <Help>{es.methods.archiveHelp}</Help>
      <ErrorText>{archive.isError ? es.settings.failed : undefined}</ErrorText>
      <Button label={es.methods.confirmArchive} disabled={archive.isPending} onPress={() => archive.mutate(method.id)} />
      <LinkButton label={es.settings.cancel} onPress={() => setAsking(false)} />
    </>
  );
}

export default function MethodScreen() {
  return (
    <MethodPage help="medio">
      {({ method, members, today }) => (
        <>
          <Data method={method} members={members} />
          {method.closing && method.due && <StatementList methodId={method.id} today={today} />}
          <Cards method={method} members={members} />
          <Actions method={method} />
        </>
      )}
    </MethodPage>
  );
}
