import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import type { Member } from '@/domain/permissions';
import { archiveCard, saveCard, type Card, type CardDraft } from '@/features/payment-methods/api';
import { MethodPage } from '@/features/payment-methods/MethodPage';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { Button, Chips, ErrorText, Field, Help, LinkButton } from '@/ui/controls';
import { Action, ActionBar } from '@/ui/ActionBar';
import { useOpenedVersion } from '@/ui/useOpenedVersion';
import { useSave } from '@/ui/useSave';
import { InfoButton } from '@/ui/InfoButton';
import { Gone } from '@/ui/Gone';

const NEW = 'nueva';

function ArchiveCard({ card, onDone }: { card: Card; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const archive = useSave(archiveCard, onDone);
  if (!asking) {
    return <ActionBar><Action icon="archive-outline" label={es.actions.archive} name={es.methods.archiveCard} onPress={() => setAsking(true)} /></ActionBar>;
  }
  return (
    <>
      <Help>{es.methods.archiveCardHelp}</Help>
      <ErrorText>{errorText(archive.error)}</ErrorText>
      <Button label={es.methods.confirmArchive} disabled={archive.isPending} onPress={() => archive.mutate(card.id)} />
      <LinkButton label={es.settings.cancel} onPress={() => setAsking(false)} />
    </>
  );
}

type FormProps = { card: Card | null; methodId: string; people: Member[]; onDone: () => void; onVersion?: (version: number) => void };

function CardForm({ card, methodId, people, onDone, onVersion = () => {} }: FormProps) {
  const [holderId, setHolderId] = useState(card?.holderId ?? null);
  const [label, setLabel] = useState(card?.label ?? '');
  const save = useSave(async (draft: CardDraft) => onVersion((await saveCard(draft)).version), onDone);
  const holder = people.find((m) => m.id === holderId);
  return (
    <>
      <Chips label={es.methods.cardHolder} options={people.map((m) => ({ value: m.id, label: m.name }))} value={holder?.id ?? null} onChange={setHolderId} />
      <Field
        label={es.methods.cardLabel} info={<InfoButton title={es.methods.cardLabel} text={es.methods.cardLabelHelp} />}
        value={label} onChangeText={setLabel} maxLength={40}
      />
      <ErrorText>{errorText(save.error)}</ErrorText>
      <Button
        label={es.methods.saveCard}
        disabled={save.isPending || !holder || label.trim() === ''}
        onPress={() => holder && save.mutate({
          id: card?.id ?? null, version: card?.version ?? null, methodId, holderId: holder.id, label,
          splitMode: card?.splitMode ?? null, assignedId: card?.assignedId ?? null,
        })}
      />
    </>
  );
}

/** Como los datos del medio: si alguien cambia la tarjeta mientras se edita, vuelve a empezar con lo nuevo y lo dice. */
function EditCard({ card, ...props }: Omit<FormProps, 'card' | 'onVersion'> & { card: Card }) {
  const edit = useOpenedVersion(card.version);
  return (
    <>
      {edit.changed && <ErrorText>{es.errors.stale}</ErrorText>}
      <CardForm key={card.version} card={card} onVersion={edit.saved} {...props} />
    </>
  );
}

export default function CardScreen() {
  const router = useRouter();
  const { cardId } = useLocalSearchParams<{ cardId: string }>();
  const close = () => router.back();
  return (
    <MethodPage help="tarjeta" title={cardId === NEW ? es.methods.newCard : es.methods.card}>
      {({ method, members }) => {
        const card = method.cards.find((c) => c.id === cardId) ?? null;
        if (!card && cardId !== NEW) return <Gone>{es.members.unavailable}</Gone>;
        const people = members.filter((m) => m.kind === 'person');
        return (
          <>
            {card
              ? <EditCard key={cardId} card={card} methodId={method.id} people={people} onDone={close} />
              : <CardForm card={null} methodId={method.id} people={people} onDone={close} />}
            {card && <ArchiveCard card={card} onDone={close} />}
          </>
        );
      }}
    </MethodPage>
  );
}
