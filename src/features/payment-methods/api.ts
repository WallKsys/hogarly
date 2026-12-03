import type { Input, Output } from '@/domain/api';
import type { AnyDateRule, LocalDate } from '@/domain/dateRule';
import { callApi } from '@/lib/api';
import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type SplitMode = Database['public']['Enums']['split_mode'];
/** `splitMode` en `null`: el del medio. `version`: para mandarla al editar (ediciones a la vez). */
export type Card = {
  id: string; holderId: string; label: string | null; splitMode: SplitMode | null; assignedId: string | null; version: number;
};
export type Method = {
  id: string;
  name: string;
  /** `null`: paga quien carga. */
  payerId: string | null;
  splitMode: SplitMode;
  /** Con `assigned_to_member`, `null` es "quien la usa". */
  assignedId: string | null;
  installments: boolean;
  closing: AnyDateRule | null;
  due: AnyDateRule | null;
  hasStatements: boolean;
  cards: Card[];
  /** La de sus datos, para mandarla al editar (ediciones a la vez). */
  version: number;
};
/** Sin `id` ni `version`, uno nuevo. */
export type MethodDraft = Omit<Method, 'id' | 'hasStatements' | 'cards' | 'version'> & {
  id: string | null;
  version: number | null;
  firstClosesOn: LocalDate | null;
  firstCycleOffset: number | null;
};

export const methodsKey = (userId: string | null) => ['payment-methods', userId] as const;

export async function fetchMethods(): Promise<Method[]> {
  const [methods, cards] = await Promise.all([
    // Si tiene resúmenes lo cuenta la base, sin traerlos.
    supabase.from('payment_methods').select('*, card_statements(count)').is('archived_at', null).order('created_at').order('name'),
    supabase.from('payment_cards').select('id, payment_method_id, holder_member_id, label, split_mode, assigned_member_id, version').is('archived_at', null).order('id'),
  ]);
  if (methods.error) throw methods.error;
  if (cards.error) throw cards.error;
  return methods.data.map((m) => ({
    id: m.id,
    name: m.name,
    payerId: m.payer_member_id,
    splitMode: m.default_split_mode,
    assignedId: m.assigned_member_id,
    installments: m.allows_installments,
    closing: m.closing_rule as AnyDateRule | null,
    due: m.due_rule as AnyDateRule | null,
    hasStatements: (m.card_statements[0]?.count ?? 0) > 0,
    cards: cards.data.filter((c) => c.payment_method_id === m.id).map((c) => ({
      id: c.id, holderId: c.holder_member_id, label: c.label, splitMode: c.split_mode, assignedId: c.assigned_member_id, version: c.version,
    })),
    version: m.version,
  }));
}

/** Sin `id`, lo crea. Devuelve su versión, para reconocer el cambio propio. */
export async function saveMethod({ id, version, ...m }: MethodDraft): Promise<Output<'savePaymentMethod'>> {
  return callApi('savePaymentMethod', {
    ...(id === null || version === null ? {} : { id, version }),
    name: m.name,
    payerId: m.payerId,
    splitMode: m.splitMode,
    assignedId: m.assignedId,
    installments: m.installments,
    closing: m.closing as Input<'savePaymentMethod'>['closing'],
    due: m.due as Input<'savePaymentMethod'>['due'],
    firstClosesOn: m.firstClosesOn,
    firstCycleOffset: m.firstCycleOffset,
  });
}

export type CardDraft = Omit<Card, 'id' | 'label' | 'version'> & { id: string | null; version: number | null; methodId: string; label: string };

export async function saveCard({ id, version, ...c }: CardDraft): Promise<Output<'saveCard'>> {
  return callApi('saveCard', { ...(id === null || version === null ? {} : { id, version }), ...c });
}

export async function archiveCard(id: string): Promise<void> {
  await callApi('archiveCard', { id });
}

export async function archiveMethod(id: string): Promise<void> {
  await callApi('archivePaymentMethod', { id });
}
