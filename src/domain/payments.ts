// Los pagos entre miembros: los estados, quién puede con cada paso y las marcas que quedan (diseño 5.8).
// Lo usan la función `api`, que decide, y la app, que muestra los botones.

export type PaymentStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled';
export type PaymentAction = 'edit' | 'cancel' | 'confirm' | 'reject' | 'undo';
/** `userId` nulo: no usa la app. `active` falso: ya se fue. En los dos casos actúa su responsable. */
export type PayParty = { id: string; userId: string | null; active: boolean; guardianId: string | null };
type Pair = { fromId: string; toId: string };

const ACTIONS: PaymentAction[] = ['edit', 'cancel', 'confirm', 'reject', 'undo'];
const NEXT: Record<PaymentAction, Partial<Record<PaymentStatus, PaymentStatus>>> = {
  edit: { pending: 'pending' },
  cancel: { pending: 'cancelled' },
  confirm: { pending: 'confirmed' },
  reject: { pending: 'rejected' },
  undo: { confirmed: 'pending' },
};

export const nextStatus = (action: PaymentAction, status: PaymentStatus): PaymentStatus | null => NEXT[action][status] ?? null;

const registered = (p: PayParty) => p.userId !== null && p.active;

/** Quién actúa por una persona: ella si usa la app y está en el hogar; si no, su responsable. */
function speaker(id: string, people: PayParty[]): string | null {
  const person = people.find((p) => p.id === id);
  if (!person) return null;
  return registered(person) ? person.id : person.guardianId;
}

export const isPayerSide = (meId: string, fromId: string, people: PayParty[]): boolean =>
  meId === fromId || meId === speaker(fromId, people);

/**
 * Quiénes pueden confirmar o rechazar: quien actúa por el que cobra. Si además actúa por el que paga y confirmaría en
 * nombre de otro, se estaría descontando su propia deuda (o repartiendo entre dos a su cargo): confirma otro registrado;
 * si no hay, él. Si cobra él mismo no hay conflicto: confirmar solo baja lo que le deben.
 */
function confirmers({ fromId, toId }: Pair, people: PayParty[]): string[] {
  const receiver = speaker(toId, people);
  if (receiver === null) return [];
  const payer = speaker(fromId, people);
  if (receiver !== payer || receiver === toId) return [receiver];
  const others = people.filter((p) => registered(p) && p.id !== payer && p.id !== fromId && p.id !== toId).map((p) => p.id);
  return others.length > 0 ? others : [receiver];
}

export function paymentActions(meId: string, payment: Pair & { status: PaymentStatus }, people: PayParty[]): PaymentAction[] {
  const payer = isPayerSide(meId, payment.fromId, people);
  const receiver = confirmers(payment, people).includes(meId);
  return ACTIONS.filter((action) => nextStatus(action, payment.status) !== null && (action === 'edit' || action === 'cancel' ? payer : receiver));
}

/** Cómo nace un pago que carga `meId`: quien paga lo deja por confirmar, quien cobra lo carga confirmado. `null`: no puede. */
export function registration(meId: string, fromId: string, toId: string, people: PayParty[]): 'pending' | 'confirmed' | null {
  if (meId === toId) return 'confirmed';
  if (isPayerSide(meId, fromId, people)) return 'pending';
  return meId === speaker(toId, people) ? 'confirmed' : null;
}

/** Lo que queda anotado al confirmar o rechazar. */
export const marks = (meId: string, fromId: string, toId: string, people: PayParty[]): { onBehalf: boolean; byPayer: boolean } =>
  ({ onBehalf: meId !== toId, byPayer: meId !== toId && isPayerSide(meId, fromId, people) });

/** Los rechazados se le muestran a quien pagó durante este tiempo (para que vea la nota). */
const REJECTED_DAYS = 30;

export const showsRejected = (
  meId: string, payment: { fromId: string; status: PaymentStatus; resolvedAt: string | null }, people: PayParty[], now: Date,
): boolean =>
  payment.status === 'rejected' && payment.resolvedAt !== null && isPayerSide(meId, payment.fromId, people)
  && now.getTime() - Date.parse(payment.resolvedAt) <= REJECTED_DAYS * 24 * 60 * 60 * 1000;
