import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import type { Member } from '@/features/members/members';
import { archiveCard, saveCard, type Card } from '@/features/payment-methods/api';
import { MethodPage } from '@/features/payment-methods/MethodPage';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { Button, Chips, ErrorText, Field, Help, LinkButton } from '@/ui/controls';
import { useSave } from '@/ui/useSave';

const NEW = 'nueva';

function ArchiveCard({ card, onDone }: { card: Card; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const archive = useSave(archiveCard, onDone);
  if (!asking) return <LinkButton label={es.methods.archiveCard} onPress={() => setAsking(true)} />;
  return (
    <>
      <Help>{es.methods.archiveCardHelp}</Help>
      <ErrorText>{errorText(archive.error)}</ErrorText>
      <Button label={es.methods.confirmArchive} disabled={archive.isPending} onPress={() => archive.mutate(card.id)} />
      <LinkButton label={es.settings.cancel} onPress={() => setAsking(false)} />
    </>
  );
}

function CardForm({ card, methodId, people, onDone }: { card: Card | null; methodId: string; people: Member[]; onDone: () => void }) {
  const [holderId, setHolderId] = useState(card?.holderId ?? null);
  const [label, setLabel] = useState(card?.label ?? '');
  const save = useSave(saveCard, onDone);
  const holder = people.find((m) => m.id === holderId);
  return (
    <>
      <Chips label={es.methods.cardHolder} options={people.map((m) => ({ value: m.id, label: m.name }))} value={holder?.id ?? null} onChange={setHolderId} />
      <Field label={es.methods.cardLabel} value={label} onChangeText={setLabel} maxLength={40} />
      <Help>{es.methods.cardLabelHelp}</Help>
      <ErrorText>{errorText(save.error)}</ErrorText>
      <Button
        label={es.methods.saveCard}
        disabled={save.isPending || !holder || label.trim() === ''}
        onPress={() => holder && save.mutate({
          id: card?.id ?? null, methodId, holderId: holder.id, label,
          splitMode: card?.splitMode ?? null, assignedId: card?.assignedId ?? null,
        })}
      />
    </>
  );
}

export default function CardScreen() {
  const router = useRouter();
  const { cardId } = useLocalSearchParams<{ cardId: string }>();
  const close = () => router.back();
  return (
    <MethodPage title={cardId === NEW ? es.methods.newCard : es.methods.card}>
      {({ method, members }) => {
        const card = method.cards.find((c) => c.id === cardId) ?? null;
        if (!card && cardId !== NEW) return <Help>{es.members.unavailable}</Help>;
        return (
          <>
            <CardForm key={cardId} card={card} methodId={method.id} people={members.filter((m) => m.kind === 'person')} onDone={close} />
            {card && <ArchiveCard card={card} onDone={close} />}
          </>
        );
      }}
    </MethodPage>
  );
}
