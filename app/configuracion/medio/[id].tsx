import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { nextOccurrence, parseDate, type AnyDateRule, type LocalDate } from '@/domain/dateRule';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchPeriodSettings, periodKey } from '@/features/household/period';
import { canConfirmFor, type Member } from '@/features/members/members';
import { useMembers } from '@/features/members/useMembers';
import { archiveCard, archiveMethod, fetchMethods, methodsKey, saveCard, saveMethod, type Card, type Method, type SplitMode } from '@/features/payment-methods/api';
import { StatementList } from '@/features/payment-methods/StatementList';
import { es } from '@/i18n/es';
import { Button, Chips, ErrorText, Field, Help, Label, LinkButton, Row, Screen, YES_NO } from '@/ui/controls';
import { defaultRule, StatementRulePicker } from '@/ui/DateRulePicker';
import { QueryStatus } from '@/ui/QueryStatus';
import { saveErrorText, useSave } from '@/ui/useSave';

const NONE = '';
const SPLIT_MODES: { value: SplitMode; label: string }[] = [
  { value: 'household_rule', label: es.methods.householdRule },
  { value: 'assigned_to_member', label: es.methods.assigned },
  { value: 'ask_always', label: es.methods.askAlways },
];
const STATEMENT = [
  { value: 'off', label: es.methods.withoutStatement },
  { value: 'on', label: es.methods.withStatement },
] as const;
const OFFSETS = [
  { value: 0, label: es.methods.samePeriod },
  { value: 1, label: es.methods.nextPeriod },
];
const asOptions = (members: Member[]) => members.map((m) => ({ value: m.id, label: m.name }));

type Form = {
  name: string;
  payerId: string;
  splitMode: SplitMode;
  assignedId: string;
  installments: boolean;
  closing: AnyDateRule | null;
  due: AnyDateRule | null;
  firstText: string;
  offset: number;
};

const toForm = (m: Method | null): Form => ({
  name: m?.name ?? '',
  payerId: m?.payerId ?? NONE,
  splitMode: m?.splitMode ?? 'household_rule',
  assignedId: m?.assignedId ?? NONE,
  installments: m?.installments ?? false,
  closing: m?.closing ?? null,
  due: m?.due ?? null,
  firstText: '',
  offset: 0,
});

function MethodForm({ method, members, today }: { method: Method | null; members: Member[]; today: LocalDate }) {
  const router = useRouter();
  const [form, setForm] = useState(() => toForm(method));
  const update = (change: Partial<Form>) => setForm((current) => ({ ...current, ...change }));
  const save = useSave(saveMethod, () => router.back());

  // Sin pagador fijo, como el efectivo, no hay resumen.
  const closing = form.payerId === NONE ? null : form.closing;
  const due = form.payerId === NONE ? null : form.due;
  const asksFirst = closing !== null && !method?.hasStatements;
  const firstClosesOn = !closing ? null : closing.kind === 'manual' ? parseDate(form.firstText) : nextOccurrence(closing, today);
  const firstIsPast = asksFirst && firstClosesOn !== null && firstClosesOn < today;
  const ready = form.name.trim() !== '' && (!asksFirst || (firstClosesOn !== null && !firstIsPast));

  return (
    <>
      <Field label={es.methods.name} value={form.name} onChangeText={(name) => update({ name })} maxLength={40} />
      <Chips
        label={es.methods.payer}
        options={[{ value: NONE, label: es.methods.whoLoads }, ...asOptions(members)]}
        value={form.payerId}
        onChange={(payerId) => update({ payerId })}
      />
      <Chips<SplitMode> label={es.methods.split} options={SPLIT_MODES} value={form.splitMode} onChange={(splitMode) => update({ splitMode })} />
      {form.splitMode === 'assigned_to_member' && (
        <Chips
          label={es.methods.assignedTo}
          options={[{ value: NONE, label: es.methods.whoUses }, ...asOptions(members.filter((m) => m.kind === 'person'))]}
          value={form.assignedId}
          onChange={(assignedId) => update({ assignedId })}
        />
      )}
      <Chips
        label={es.methods.installments}
        options={YES_NO}
        value={form.installments ? 'on' : 'off'}
        onChange={(value) => update({ installments: value === 'on' })}
      />
      {form.payerId !== NONE && (
        <Chips
          label={es.methods.closing}
          options={STATEMENT}
          value={closing ? 'on' : 'off'}
          onChange={(value) => update(value === 'on'
            ? { closing: closing ?? defaultRule('day_of_month'), due: due ?? defaultRule('day_of_month') }
            : { closing: null, due: null })}
        />
      )}
      {closing && due && (
        <>
          <StatementRulePicker label={es.methods.closes} value={closing} today={today} onChange={(rule) => update({ closing: rule })} />
          <StatementRulePicker label={es.methods.due} value={due} today={today} onChange={(rule) => update({ due: rule })} />
        </>
      )}
      {asksFirst && closing?.kind === 'manual' && (
        <Field label={es.methods.firstClosing} value={form.firstText} onChangeText={(firstText) => update({ firstText })} maxLength={10} />
      )}
      <ErrorText>{firstIsPast ? es.methods.firstClosingPast : undefined}</ErrorText>
      {asksFirst && <Chips label={es.methods.firstPeriod} options={OFFSETS} value={form.offset} onChange={(offset) => update({ offset })} />}
      <ErrorText>{saveErrorText(save.error)}</ErrorText>
      <Button
        label={es.settings.save}
        disabled={save.isPending || !ready}
        onPress={() => save.mutate({
          id: method?.id ?? null,
          name: form.name,
          payerId: form.payerId || null,
          splitMode: form.splitMode,
          assignedId: form.splitMode === 'assigned_to_member' ? form.assignedId || null : null,
          installments: form.installments,
          closing,
          due,
          firstClosesOn: asksFirst ? firstClosesOn : null,
          firstCycleOffset: asksFirst ? form.offset : null,
        })}
      />
    </>
  );
}

function EditCard({ card, methodId, people, onClose }: { card: Card; methodId: string; people: Member[]; onClose: () => void }) {
  const [holderId, setHolderId] = useState(card.holderId);
  const [label, setLabel] = useState(card.label ?? '');
  const [archiving, setArchiving] = useState(false);
  const save = useSave(saveCard, onClose);
  const archive = useSave(archiveCard, onClose);
  const busy = save.isPending || archive.isPending;
  const error = saveErrorText(save.error ?? archive.error);
  if (archiving) {
    return (
      <>
        <Help>{es.methods.archiveCardHelp}</Help>
        <ErrorText>{error}</ErrorText>
        <Button label={es.methods.confirmArchive} disabled={busy} onPress={() => archive.mutate(card.id)} />
        <LinkButton label={es.settings.cancel} onPress={() => setArchiving(false)} />
      </>
    );
  }
  return (
    <>
      <Chips label={es.methods.cardHolder} options={asOptions(people)} value={holderId} onChange={setHolderId} />
      <Field label={es.methods.cardLabel} value={label} onChangeText={setLabel} maxLength={40} />
      <ErrorText>{error}</ErrorText>
      <Button
        label={es.methods.saveCard}
        disabled={busy}
        onPress={() => save.mutate({ id: card.id, methodId, holderId, label, splitMode: card.splitMode, assignedId: card.assignedId })}
      />
      <LinkButton label={es.methods.archiveCard} disabled={busy} onPress={() => setArchiving(true)} />
      <LinkButton label={es.settings.cancel} onPress={onClose} />
    </>
  );
}

function Cards({ method, people, me }: { method: Method; people: Member[]; me: Member }) {
  const [holderId, setHolderId] = useState(me.id);
  const [label, setLabel] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const save = useSave(saveCard, () => setLabel(''));
  return (
    <>
      <Label>{es.methods.cards}</Label>
      {method.cards.map((card) => editing === card.id ? (
        <EditCard key={card.id} card={card} methodId={method.id} people={people} onClose={() => setEditing(null)} />
      ) : (
        <Row
          key={card.id}
          label={card.label ?? es.methods.unnamedCard}
          detail={people.find((m) => m.id === card.holderId)?.name}
          onPress={() => setEditing(card.id)}
        />
      ))}
      <Chips label={es.methods.cardHolder} options={asOptions(people)} value={holderId} onChange={setHolderId} />
      <Field label={es.methods.cardLabel} value={label} onChangeText={setLabel} maxLength={40} />
      <ErrorText>{saveErrorText(save.error)}</ErrorText>
      <LinkButton
        label={es.methods.addCard}
        disabled={save.isPending}
        onPress={() => save.mutate({ id: null, methodId: method.id, holderId, label, splitMode: null, assignedId: null })}
      />
    </>
  );
}

function Archive({ method }: { method: Method }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const archive = useSave(archiveMethod, () => router.back());
  if (!asking) return <LinkButton label={es.methods.archive} onPress={() => setAsking(true)} />;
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
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useSession();
  const { query, me, isAdmin } = useMembers();
  const methods = useQuery({ queryKey: methodsKey(userId), queryFn: fetchMethods });
  const period = useQuery({ queryKey: periodKey(userId), queryFn: fetchPeriodSettings });
  const isNew = id === 'nuevo';
  const method = methods.data?.find((m) => m.id === id) ?? null;
  const title = method?.name ?? es.methods.newTitle;

  if (!query.data || !me || !methods.data || !period.data) {
    const pending = [query, methods, period].find((q) => !q.data) ?? query;
    return <Screen title={es.methods.title}><QueryStatus query={pending} /></Screen>;
  }
  const allowed = isNew ? isAdmin : method && (isAdmin || (method.closing && canConfirmFor(method.payerId, me, query.data.members)));
  if (!allowed) return <Screen title={es.methods.title}><Help>{es.members.unavailable}</Help></Screen>;
  return (
    <Screen title={title}>
      {isAdmin && <MethodForm key={id} method={method} members={query.data.members} today={period.data.today} />}
      {method?.closing && method.due && <StatementList methodId={method.id} today={period.data.today} />}
      {isAdmin && method && <Cards method={method} people={query.data.members.filter((m) => m.kind === 'person')} me={me} />}
      {isAdmin && method && <Archive method={method} />}
    </Screen>
  );
}
