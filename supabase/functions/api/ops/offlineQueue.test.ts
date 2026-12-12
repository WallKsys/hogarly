// De punta a punta: la cola real del celular (`src/offline`) conectada a las operaciones reales de `api` y a
// la base local. La señal se corta y se devuelve a mano: lo que se mira es lo que queda guardado en la base.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { todayIn } from '@/domain/dateRule.ts';
import type { ErrorKey } from '@/domain/errors.ts';
import { ApiError } from '@/lib/api';
import { createOutboxStore } from '@/offline/store';
import type { Ctx } from '../db.ts';
import { toFailure } from '../errors.ts';
import { ANA, asMember, asOwner, seedHome } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const NOW = new Date();
const TODAY = todayIn('America/Argentina/Buenos_Aires', NOW);
const HH = '10000000-0000-0000-0000-000000000000';
const COMIDA = 'ca000000-0000-0000-0000-000000000000';
const CASH = 'd1000000-0000-0000-0000-000000000000';
const DEBIT = 'd2000000-0000-0000-0000-000000000000'; // con cuotas
const AJENO = 'd9000000-0000-0000-0000-000000000000'; // medio del otro hogar

beforeEach(async () => {
  await AsyncStorage.clear();
  await seedHome();
  await asOwner(async (tx) => {
    await tx`insert into public.payment_methods (id, household_id, name, payer_member_id, allows_installments, closing_rule, due_rule) values
      (${CASH}, ${HH}, 'Efectivo', null, false, null, null),
      (${DEBIT}, ${HH}, 'Débito', null, true, null, null),
      (${AJENO}, '20000000-0000-0000-0000-000000000000', 'Ajeno', null, false, null, null)`;
  });
});

type Wire = { up: boolean; order: string[]; lostReply: Set<string> };
const wire = (): Wire => ({ up: false, order: [], lostReply: new Set() });

/** El celular de Ana con la cola real; `wire` es la señal: sin señal nada llega a `api`. */
function phone(ctx: Ctx, line: Wire) {
  return createOutboxStore({
    userId: ANA,
    now: () => new Date().toISOString(),
    send: async (item) => {
      if (!line.up) throw new ApiError('unexpected', { noSignal: true });
      line.order.push(item.id);
      let result: unknown;
      try {
        result = await runCall(ctx, parseCall({ op: item.op, input: item.input }));
      } catch (error) {
        const { key, ...data } = toFailure(error).error;
        throw new ApiError(key as ErrorKey, data);
      }
      // El servidor la guardó pero la respuesta se perdió por el camino.
      if (line.lostReply.delete(item.id)) throw new ApiError('unexpected', { noSignal: true });
      return result;
    },
  });
}

const buy = (concept: string, change: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(), purchasedOn: TODAY, methodId: CASH, categoryId: COMIDA, concept,
  amount: { kind: 'total' as const, minor: 3000 }, split: { scope: 'common' as const }, ...change,
}) as never;
const idOf = (purchase: { id: string }) => purchase.id;
const entry = (input: { id: string }) => ({ op: 'createPurchase' as const, input: input as never });
const installments = async (ctx: Ctx, purchaseId: string) => {
  const [row] = await ctx.tx<{ n: number }[]>`select count(*)::int as n from public.transactions where purchase_id = ${purchaseId}`;
  return row!.n;
};
const archive = (methodId: string) => asOwner(async (tx) => { await tx`update public.payment_methods set archived_at = now() where id = ${methodId}`; });

test('sin señal se cargan cuatro compras; al volver llegan una vez y en orden, el rechazado queda aparte y el archivado mientras tanto se acepta', async () => {
  await archive(DEBIT);
  await asMember(ANA, async (ctx) => {
    const line = wire();
    const store = phone(ctx, line);
    const [a, b, d, e] = [buy('A'), buy('B', { methodId: DEBIT, installments: { count: 3, first: 1 } }), buy('D', { methodId: AJENO }), buy('E')];
    for (const purchase of [a, b, d, e]) expect(await store.submit(entry(purchase))).toEqual({ kind: 'queued' });
    expect(store.getItems()).toHaveLength(4);
    expect(await installments(ctx, idOf(a))).toBe(0);

    line.up = true;
    await store.flush();
    expect(line.order).toEqual([a, b, d, e].map(idOf));
    expect(store.getItems()).toMatchObject([{ id: idOf(d), status: 'rejected', rejection: { key: 'not_found' } }]);
    expect(await Promise.all([a, b, d, e].map((p) => installments(ctx, idOf(p))))).toEqual([1, 3, 0, 1]);

    await store.flush();
    await store.flush();
    expect(line.order).toHaveLength(4); // nada más se envía
  }, { now: NOW });
});

test('una respuesta perdida y el reenvío dejan una sola compra', async () => {
  await asMember(ANA, async (ctx) => {
    const line = wire();
    const store = phone(ctx, line);
    const a = buy('A', { methodId: DEBIT, installments: { count: 2, first: 1 } });
    line.up = true;
    line.lostReply.add(idOf(a));
    expect(await store.submit(entry(a))).toEqual({ kind: 'queued' });
    expect(await installments(ctx, idOf(a))).toBe(2); // el servidor sí la guardó

    await store.flush();
    expect(line.order).toEqual([idOf(a), idOf(a)]);
    expect(store.getItems()).toEqual([]);
    expect(await installments(ctx, idOf(a))).toBe(2);
  }, { now: NOW });
});

test('con señal, un medio archivado se rechaza al instante: lo archivado solo se perdona a lo que esperó en la cola', async () => {
  await archive(DEBIT);
  await asMember(ANA, async (ctx) => {
    const line = wire();
    line.up = true;
    const store = phone(ctx, line);
    const b = buy('B', { methodId: DEBIT });
    expect(await store.submit(entry(b))).toMatchObject({ kind: 'rejected', error: { key: 'rule', data: { reason: 'archived' } } });
    expect(store.getItems()).toEqual([]);
    expect(await installments(ctx, idOf(b))).toBe(0);
  }, { now: NOW });
});
