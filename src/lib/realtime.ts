import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export type HouseholdTable = 'households' | 'household_members' | 'household_invitations' | 'billing_cycles'
  | 'categories' | 'payment_methods' | 'payment_cards' | 'card_statements' | 'budget_configs'
  | 'purchases' | 'transactions' | 'transaction_shares' | 'recurring_expenses' | 'recurring_shares' | 'recurring_occurrences'
  | 'settlement_payments';

/** Tabla → primer elemento de las queryKey que la leen (directo o por una relación). */
export const TABLE_QUERIES: Record<HouseholdTable, string[]> = {
  households: ['members', 'period-settings', 'settlement', 'invitations', 'household-info', 'balances'],
  household_members: ['members', 'my-profile', 'my-household', 'member-resources', 'member-exit-status', 'balances'],
  household_invitations: ['invitations', 'my-invitations'],
  billing_cycles: ['period-settings', 'household-info', 'cycles', 'balances'],
  categories: ['categories'],
  payment_methods: ['payment-methods', 'member-resources', 'statements'],
  payment_cards: ['payment-methods', 'member-resources'],
  card_statements: ['statements', 'payment-methods'],
  budget_configs: ['budget'],
  purchases: ['expenses', 'expense', 'search-expenses', 'refunds', 'linkable', 'balances', 'category-usage', 'member-exit-status'],
  transactions: ['occurrences', 'expenses', 'expense', 'search-expenses', 'refunds', 'linkable', 'balances', 'category-usage', 'used-currencies', 'member-exit-status'],
  transaction_shares: ['expenses', 'expense', 'search-expenses', 'refunds', 'linkable', 'balances', 'member-exit-status'],
  recurring_expenses: ['recurring', 'used-currencies'],
  recurring_shares: ['recurring'],
  recurring_occurrences: ['occurrences', 'expenses', 'expense', 'search-expenses'],
  settlement_payments: ['balances', 'member-exit-status'],
};

const DEBOUNCE_MS = 300;

function isHouseholdTable(table: unknown): table is HouseholdTable {
  return typeof table === 'string' && Object.hasOwn(TABLE_QUERIES, table);
}

/** La base avisa qué tabla cambió en el canal privado del hogar; se relee solo lo que la usa. */
export function useHouseholdChanges(householdId: string | null) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (householdId === null) return;
    const changed = new Set<HouseholdTable>();
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Varios avisos seguidos (una operación toca varias tablas) dan una sola relectura.
    function flush() {
      timer = undefined;
      const keys = new Set([...changed].flatMap((table) => TABLE_QUERIES[table]));
      changed.clear();
      if (keys.size === 0) return;
      void queryClient.invalidateQueries({ predicate: (query) => keys.has(String(query.queryKey[0])) });
    }

    const channel = supabase.channel(`hogar:${householdId}`, { config: { private: true } })
      .on('broadcast', { event: 'changed' }, ({ payload }: { payload?: { table?: unknown } }) => {
        if (!isHouseholdTable(payload?.table)) return;
        changed.add(payload.table);
        timer ??= setTimeout(flush, DEBOUNCE_MS);
      });

    // El canal es privado: necesita el token vigente antes de suscribirse y cada vez que se renueva.
    let active = true;
    let subscribed = false;
    void supabase.realtime.setAuth().then(() => {
      if (!active) return;
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          // Tras una reconexión pudieron perderse avisos: se relee todo. La primera vez no hace falta.
          if (subscribed) void queryClient.invalidateQueries();
          subscribed = true;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          // supabase-js reintenta solo; acá solo queda constancia.
          console.warn(`Realtime: el canal del hogar falló (${status}), sin avisos hasta que se reconecte`);
        }
      });
    }).catch((error: unknown) => {
      console.warn('Realtime: no se pudo autorizar el canal del hogar, sin avisos en vivo', error);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'TOKEN_REFRESHED') void supabase.realtime.setAuth();
    });

    return () => {
      active = false;
      clearTimeout(timer);
      subscription.unsubscribe();
      void supabase.removeChannel(channel);
    };
  }, [householdId, queryClient]);
}
