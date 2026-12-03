import { fetchMethods } from '@/features/payment-methods/api';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));

/** Una consulta encadenada que termina en `result`. */
function chain(result: unknown): unknown {
  const query: Record<string, unknown> = {};
  for (const name of ['select', 'is', 'order']) query[name] = () => query;
  query.then = (resolve: (value: unknown) => void) => resolve(result);
  return query;
}

const row = {
  id: 'visa', name: 'Visa', payer_member_id: 'ana', default_split_mode: 'household_rule', assigned_member_id: null,
  allows_installments: true, closing_rule: null, due_rule: null,
};

test('si tiene resúmenes lo cuenta la base, sin traerlos todos', async () => {
  jest.mocked(supabase.from).mockImplementation(((table: string) => chain(
    table === 'payment_methods'
      ? { data: [{ ...row, card_statements: [{ count: 2 }] }, { ...row, id: 'deb', card_statements: [{ count: 0 }] }], error: null }
      : table === 'payment_cards' ? { data: [], error: null } : { data: null, error: { message: 'no se pide' } },
  )) as never);
  const methods = await fetchMethods();
  expect(methods.map((m) => m.hasStatements)).toEqual([true, false]);
  expect(jest.mocked(supabase.from).mock.calls.map(([table]) => table)).not.toContain('card_statements');
});
