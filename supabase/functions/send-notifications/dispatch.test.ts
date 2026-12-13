// Pruebas de avisos push: triggers de tope y pagos, encolado de resúmenes vencidos y despacho.
import { todayIn } from '@/domain/dateRule.ts';
import { parseCall, runCall } from '../api/ops/index.ts';
import { ANA, asMember, asOwner, BETO, CARO, seedHome } from '../api/test/harness.ts';
import { dispatchOutbox, enqueueDueStatements, type ExpoPushMessage, type ExpoPushTicket } from './dispatch.ts';
import { formatNotification } from './format.ts';

const CASA = '10000000-0000-0000-0000-000000000000';

beforeEach(() => seedHome());

const call = (userId: string, op: string, input: unknown, now = new Date()) =>
  asMember(userId, (ctx) => runCall(ctx, parseCall({ op, input })), { now, keep: true });

const pendingOutbox = () =>
  asOwner((tx) => tx<{ id: number; user_id: string; dedupe_key: string; payload: Record<string, unknown>; sent_at: Date | null }[]>`
    select id, user_id, dedupe_key, payload, sent_at from private.notification_outbox order by id`);

describe('formatNotification', () => {
  test('formatea tope, pagos y resúmenes en español', () => {
    expect(formatNotification({
      type: 'budget', threshold: 75, cycleId: 'c1', currencyCode: 'ARS', spentMinor: 75_000_00, budgetMinor: 100_000_00,
    })).toEqual({
      title: 'Tope del hogar al 75%',
      body: 'Llegaste al 75% del tope (ARS 75.000 de ARS 100.000)',
      data: { type: 'budget', route: '/(tabs)' },
    });

    expect(formatNotification({
      type: 'payment_rejected', paymentId: 'p1', resolverName: 'Ana', amountMinor: 15_000_00, currencyCode: 'ARS', rejectionNote: 'No llegó',
    })).toEqual({
      title: 'Pago rechazado',
      body: 'Ana rechazó tu pago de ARS 15.000: No llegó',
      data: { type: 'payment_rejected', route: '/(tabs)/saldos' },
    });

    expect(formatNotification({
      type: 'statement_close', statementId: 's1', methodName: 'Visa Galicia', closesOn: '2026-12-10',
    })).toEqual({
      title: 'Confirmar cierre de resumen',
      body: 'Confirmá la fecha de cierre de Visa Galicia',
      data: { type: 'statement_close', route: '/(tabs)' },
    });
  });
});

describe('avisos de tope del hogar', () => {
  test('encola una sola vez al cruzar 75%, saltea umbrales menores en saltos grandes y respeta notifications_enabled', async () => {
    const today = todayIn('America/Argentina/Buenos_Aires', new Date());
    // Apagamos avisos para Caro; Ana y Beto los tienen prendidos.
    await asOwner((tx) => tx`update public.household_members set notifications_enabled = false where user_id = ${CARO}`);
    await call(ANA, 'setBudget', { amountMinor: 100_000, currencyCode: 'ARS', thresholds: [75, 90, 100] });

    const [method] = await asOwner((tx) => tx<{ id: string }[]>`
      select id from public.payment_methods where household_id = ${CASA} and payer_member_id is null limit 1`);
    const [cat] = await asOwner((tx) => tx<{ id: string }[]>`
      select id from public.categories where household_id = ${CASA} limit 1`);

    // 50%: todavía no alcanza ningún umbral.
    await call(ANA, 'createPurchase', {
      id: crypto.randomUUID(),
      concept: 'Súper 1',
      amount: { kind: 'total', minor: 50_000 },
      currencyCode: 'ARS',
      purchasedOn: today,
      methodId: method!.id,
      categoryId: cat!.id,
      split: { scope: 'common' },
    });
    expect(await pendingOutbox()).toEqual([]);

    // +30% -> 80%: alcanza 75% para Ana y Beto (Caro no).
    await call(ANA, 'createPurchase', {
      id: crypto.randomUUID(),
      concept: 'Súper 2',
      amount: { kind: 'total', minor: 30_000 },
      currencyCode: 'ARS',
      purchasedOn: today,
      methodId: method!.id,
      categoryId: cat!.id,
      split: { scope: 'common' },
    });
    const after75 = await pendingOutbox();
    expect(after75.filter((r) => r.sent_at === null).map((r) => ({ user: r.user_id, threshold: r.payload.threshold }))).toEqual([
      { user: ANA, threshold: 75 },
      { user: BETO, threshold: 75 },
    ]);

    // +30% -> 110%: salta 90% y 100%; marca 90% ya visto y solo encola 100% pendiente.
    await call(ANA, 'createPurchase', {
      id: crypto.randomUUID(),
      concept: 'Súper 3',
      amount: { kind: 'total', minor: 30_000 },
      currencyCode: 'ARS',
      purchasedOn: today,
      methodId: method!.id,
      categoryId: cat!.id,
      split: { scope: 'common' },
    });
    const after110 = await pendingOutbox();
    const pendingThresholds = after110
      .filter((r) => r.sent_at === null)
      .map((r) => ({ user: r.user_id, threshold: r.payload.threshold }));
    expect(pendingThresholds).toEqual([
      { user: ANA, threshold: 75 },
      { user: BETO, threshold: 75 },
      { user: ANA, threshold: 100 },
      { user: BETO, threshold: 100 },
    ]);
  });
});

describe('avisos de pagos', () => {
  test('encola pago pendiente al receptor y confirmación/rechazo al pagador', async () => {
    const today = todayIn('America/Argentina/Buenos_Aires', new Date());
    const members = await asOwner((tx) => tx<{ id: string; user_id: string }[]>`
      select id, user_id from public.household_members where household_id = ${CASA} and user_id is not null`);
    const anaId = members.find((m) => m.user_id === ANA)!.id;
    const betoId = members.find((m) => m.user_id === BETO)!.id;

    // Beto registra un pago a Ana -> avisa a Ana (no a Beto).
    const paymentId = crypto.randomUUID();
    await call(BETO, 'registerPayment', {
      id: paymentId, fromId: betoId, toId: anaId, amount: 25_000, currencyCode: 'ARS', paidOn: today,
    });
    const afterPending = await pendingOutbox();
    expect(afterPending).toHaveLength(1);
    expect(afterPending[0]).toMatchObject({
      user_id: ANA,
      payload: { type: 'payment_pending', paymentId, fromName: 'Beto', amountMinor: 25_000 },
    });

    // Ana confirma -> avisa a Beto.
    await call(ANA, 'confirmPayment', { paymentId, version: 1 });
    const afterConfirm = await pendingOutbox();
    expect(afterConfirm).toHaveLength(2);
    expect(afterConfirm[1]).toMatchObject({
      user_id: BETO,
      payload: { type: 'payment_confirmed', paymentId, resolverName: 'Ana', amountMinor: 25_000 },
    });

    // Otro pago rechazado con nota -> avisa a Beto con la nota.
    const payment2 = crypto.randomUUID();
    await call(BETO, 'registerPayment', {
      id: payment2, fromId: betoId, toId: anaId, amount: 10_000, currencyCode: 'ARS', paidOn: today,
    });
    await call(ANA, 'rejectPayment', { paymentId: payment2, version: 1, note: 'Falta comprobante' });
    const afterReject = await pendingOutbox();
    const rejected = afterReject.find((r) => r.payload.type === 'payment_rejected');
    expect(rejected).toMatchObject({
      user_id: BETO,
      payload: { type: 'payment_rejected', paymentId: payment2, rejectionNote: 'Falta comprobante' },
    });
  });
});

describe('resúmenes vencidos y despacho a Expo', () => {
  test('encola resúmenes estimados vencidos una vez, despacha y borra tokens DeviceNotRegistered', async () => {
    const [anaMember] = await asOwner((tx) => tx<{ id: string }[]>`
      select id from public.household_members where user_id = ${ANA}`);
    const [cycle] = await asOwner((tx) => tx<{ id: string }[]>`
      select id from public.billing_cycles where household_id = ${CASA} limit 1`);
    const [method] = await asOwner((tx) => tx<{ id: string }[]>`
      insert into public.payment_methods (household_id, name, payer_member_id, closing_rule, due_rule)
      values (${CASA}, 'Visa Hogar', ${anaMember!.id}, '{"kind":"day_of_month","day":10}'::jsonb, '{"kind":"day_of_month","day":20}'::jsonb)
      returning id`);
    await asOwner((tx) => tx`
      insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on, status)
      values (${CASA}, ${method!.id}, ${cycle!.id}, '2026-12-01', '2026-12-10', 'estimated')`);

    // Dos tokens para Ana: uno sano y uno inválido (DeviceNotRegistered).
    await asOwner((tx) => tx`
      insert into public.push_tokens (token, user_id, platform) values
      ('ExponentPushToken[ok]', ${ANA}, 'android'),
      ('ExponentPushToken[dead]', ${ANA}, 'android')`);

    const sentBatches: ExpoPushMessage[][] = [];
    const fakeSend = async (messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]> => {
      sentBatches.push(messages);
      return messages.map((m) =>
        m.to === 'ExponentPushToken[dead]'
          ? { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } }
          : { status: 'ok', id: 'ticket-1' },
      );
    };

    const result = await asOwner((tx) =>
      dispatchOutbox(tx, fakeSend, { now: new Date('2026-12-05T12:00:00Z'), checkStatements: true }));

    expect(result).toEqual({
      enqueuedStatements: 1,
      processed: 1,
      sent: 1,
      removedTokens: 1,
    });
    expect(sentBatches).toHaveLength(1);
    expect(sentBatches[0]!.map((m) => m.to).sort()).toEqual(['ExponentPushToken[dead]', 'ExponentPushToken[ok]']);
    expect(sentBatches[0]![0]).toMatchObject({
      title: 'Confirmar cierre de resumen',
      body: 'Confirmá la fecha de cierre de Visa Hogar',
      data: { type: 'statement_close', route: '/(tabs)' },
    });

    // El token muerto fue borrado y el sano quedó.
    const remainingTokens = await asOwner((tx) => tx<{ token: string }[]>`select token from public.push_tokens order by token`);
    expect(remainingTokens).toEqual([{ token: 'ExponentPushToken[ok]' }]);

    // Correr de nuevo no vuelve a encolar ni enviar nada.
    const second = await asOwner((tx) => enqueueDueStatements(tx, new Date('2026-12-05T12:00:00Z')));
    expect(second).toBe(0);
  });
});
