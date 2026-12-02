import type { AnyDateRule, LocalDate } from '@/domain/dateRule';
import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type SplitMode = Database['public']['Enums']['split_mode'];
/** `splitMode` en `null`: el del medio. */
export type Card = { id: string; holderId: string; label: string | null; splitMode: SplitMode | null; assignedId: string | null };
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
};
export type MethodDraft = Omit<Method, 'id' | 'hasStatements' | 'cards'> & {
  id: string | null;
  firstClosesOn: LocalDate | null;
  firstCycleOffset: number | null;
};

export const methodsKey = (userId: string | null) => ['payment-methods', userId] as const;

export async function fetchMethods(): Promise<Method[]> {
  const [methods, cards, statements] = await Promise.all([
    supabase.from('payment_methods').select('*').is('archived_at', null).order('created_at').order('name'),
    supabase.from('payment_cards').select('id, payment_method_id, holder_member_id, label, split_mode, assigned_member_id').is('archived_at', null).order('id'),
    supabase.from('card_statements').select('payment_method_id'),
  ]);
  if (methods.error) throw methods.error;
  if (cards.error) throw cards.error;
  if (statements.error) throw statements.error;
  return methods.data.map((m) => ({
    id: m.id,
    name: m.name,
    payerId: m.payer_member_id,
    splitMode: m.default_split_mode,
    assignedId: m.assigned_member_id,
    installments: m.allows_installments,
    closing: m.closing_rule as AnyDateRule | null,
    due: m.due_rule as AnyDateRule | null,
    hasStatements: statements.data.some((s) => s.payment_method_id === m.id),
    cards: cards.data.filter((c) => c.payment_method_id === m.id).map((c) => ({ id: c.id, holderId: c.holder_member_id, label: c.label, splitMode: c.split_mode, assignedId: c.assigned_member_id })),
  }));
}

// Las funciones admiten null en estos parámetros; los tipos generados, no.
const nullable = <T>(value: T | null) => value as T;

export async function saveMethod(m: MethodDraft): Promise<string> {
  const { data, error } = await supabase.rpc('save_payment_method', {
    p_id: nullable(m.id),
    p_name: m.name,
    p_payer: nullable(m.payerId),
    p_split_mode: m.splitMode,
    p_assigned: nullable(m.assignedId),
    p_installments: m.installments,
    p_closing_rule: nullable(m.closing),
    p_due_rule: nullable(m.due),
    p_first_closes_on: nullable(m.firstClosesOn),
    p_first_cycle_offset: nullable(m.firstCycleOffset),
  });
  if (error) throw error;
  return data;
}

export type CardDraft = Omit<Card, 'id' | 'label'> & { id: string | null; methodId: string; label: string };

export async function saveCard(c: CardDraft): Promise<void> {
  const { error } = await supabase.rpc('save_card', {
    p_id: nullable(c.id),
    p_method: c.methodId,
    p_holder: c.holderId,
    p_label: c.label,
    p_split_mode: nullable(c.splitMode),
    p_assigned: nullable(c.assignedId),
  });
  if (error) throw error;
}

export async function archiveCard(id: string): Promise<void> {
  const { error } = await supabase.rpc('archive_card', { p_id: id });
  if (error) throw error;
}

export async function archiveMethod(id: string): Promise<void> {
  const { error } = await supabase.rpc('archive_payment_method', { p_id: id });
  if (error) throw error;
}
