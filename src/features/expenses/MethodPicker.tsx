import { useState } from 'react';
import type { Member } from '@/domain/permissions';
import type { Method } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { ChoiceList, Label, Row, SectionTitle } from '@/ui/controls';
import { Sheet } from '@/ui/Sheet';

/** Con qué se paga. La tarjeta adicional se elige en la misma hoja. */
export function MethodPicker({ label = es.expenses.paidWith, titled = false, methods, persons, method, card, onChange }: {
  label?: string;
  /** En Cargar: el rótulo arriba, y en la tarjeta lo elegido y los demás. */
  titled?: boolean;
  methods: Method[];
  persons: Member[];
  method: Method;
  card: Method['cards'][number] | null;
  onChange: (methodId: string, cardId: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const cardName = (c: Method['cards'][number]) => c.label ?? persons.find((p) => p.id === c.holderId)?.name ?? '';
  const chosen = card ? `${method.name} · ${cardName(card)}` : method.name;
  return (
    <>
      {titled && <SectionTitle>{label}</SectionTitle>}
      <Row
        {...(titled ? { label: chosen, detail: methods.filter((m) => m.id !== method.id).map((m) => m.name).join(' · ') } : { label, detail: chosen })}
        name={`${label}: ${chosen}`} action={es.expenses.change} onPress={() => setOpen(true)}
      />
      <Sheet title={label} visible={open} onClose={close}>
        <ChoiceList
          label={es.expenses.method}
          options={methods.map((m) => ({ value: m.id, label: m.name }))}
          value={method.id}
          onChange={(id) => {
            // Tocar el que ya está elegido no puede sacar la tarjeta adicional.
            if (id !== method.id) onChange(id, null);
            if ((methods.find((m) => m.id === id)?.cards.length ?? 0) === 0) close();
          }}
        />
        {method.cards.length > 0 && (
          <>
            <Label>{es.expenses.card}</Label>
            <ChoiceList
              label={es.expenses.card}
              options={[{ value: '', label: es.expenses.noCard }, ...method.cards.map((c) => ({ value: c.id, label: cardName(c) }))]}
              value={card?.id ?? ''}
              onChange={(value) => { onChange(method.id, value || null); close(); }}
            />
          </>
        )}
      </Sheet>
    </>
  );
}
