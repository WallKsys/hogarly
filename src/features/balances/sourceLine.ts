import type { BalanceLine } from '@/features/balances/api';
import { es } from '@/i18n/es';
import { formatDate, formatDayMonth } from '@/i18n/format';

type View = { memberId: string; otherId: string; meId: string; total: number; today: string; nameOf: (id: string) => string };

/** Un renglón de "De dónde sale": cuánto, visto contra el total de arriba, y de quién es la parte. */
export function sourceLine(line: BalanceLine, { memberId, otherId, meId, total, today, nameOf }: View): { shownMinor: number; detail: string } {
  // Arriba el total va sin signo: lo que le suma se muestra sin signo y lo que le resta, con "−".
  const shownMinor = total > 0 ? line.amountMinor : -line.amountMinor;
  // Acá está toda la historia: lo de otro año dice cuál.
  // Con espacios que no se cortan: en un renglón largo, el día y el mes bajan juntos.
  const date = (line.occurredOn.slice(0, 4) === today.slice(0, 4) ? formatDayMonth(line.occurredOn) : formatDate(line.occurredOn)).replace(/ /g, '\u00a0');
  if (line.kind === 'payment') return { shownMinor, detail: date };
  const refund = line.kind === 'refund';
  // Positivo, `memberId` debe: pagó la otra persona. En un reintegro las partes son negativas y se invierte.
  const payer = (refund ? line.amountMinor > 0 : line.amountMinor < 0) ? memberId : otherId;
  const owner = payer === memberId ? otherId : memberId;
  const t = es.balances;
  const part = owner === meId ? t.yourPart : memberId === meId ? t.theirPart : t.partOf(nameOf(owner));
  const paid = payer === meId ? (refund ? t.youGotIt : t.youPaid) : (refund ? t.gotBy : t.paidBy)(nameOf(payer));
  return { shownMinor, detail: [refund ? t.refund : null, part, paid, date].filter(Boolean).join(' · ') };
}
