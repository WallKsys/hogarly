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
  test('formatea gasto común según el porcentaje del tope', () => {
    expect(formatNotification({
      type: 'common_expense', transactionId: 't0', actorName: 'Ana', label: 'Verdulería',
      amountMinor: 12_000_00, currencyCode: 'ARS', spentMinor: null, budgetMinor: null, pct: null,
    })).toEqual({
      title: 'Nuevo gasto común',
      body: 'Ana cargó Verdulería por ARS 12.000.',
      data: { type: 'common_expense', route: '/(tabs)' },
    });

    expect(formatNotification({
      type: 'common_expense', transactionId: 't1', actorName: 'Ana', label: 'Súper',
      amountMinor: 50_000_00, currencyCode: 'ARS', spentMinor: 50_000_00, budgetMinor: 100_000_00, pct: 50,
    })).toEqual({
      title: 'Nuevo gasto común',
      body: 'Ana cargó Súper por ARS 50.000. Llevan 50% del tope.',
      data: { type: 'common_expense', route: '/(tabs)' },
    });

    expect(formatNotification({
      type: 'common_expense', transactionId: 't2', actorName: 'Beto', label: 'Carnicería',
      amountMinor: 30_000_00, currencyCode: 'ARS', spentMinor: 80_000_00, budgetMinor: 100_000_00, pct: 80, thresholds: [75, 90, 100],
    })).toEqual({
      title: 'Te estás acercando al tope del mes',
      body: 'Beto cargó Carnicería por ARS 30.000. Ya van por el 80% del tope (ARS 80.000 de ARS 100.000).',
      data: { type: 'common_expense', route: '/(tabs)' },
    });

    expect(formatNotification({
      type: 'common_expense', transactionId: 't3', actorName: 'Beto', label: 'Farmacia',
      amountMinor: 15_000_00, currencyCode: 'ARS', spentMinor: 95_000_00, budgetMinor: 100_000_00, pct: 95, thresholds: [75, 90, 100],
    })).toEqual({
      title: 'Cuidado, estás muy cerca del tope',
      body: 'Con Farmacia (ARS 15.000) llegaron al 95% del tope de ARS 100.000.',
      data: { type: 'common_expense', route: '/(tabs)' },
    });

    expect(formatNotification({
      type: 'common_expense', transactionId: 't4', actorName: 'Ana', label: 'Luz',
      amountMinor: 15_000_00, currencyCode: 'ARS', spentMinor: 100_000_00, budgetMinor: 100_000_00, pct: 100,
    })).toEqual({
      title: 'Tope del hogar alcanzado',
      body: 'Con Luz (ARS 15.000) llegaron al 100% del tope (ARS 100.000 de ARS 100.000).',
      data: { type: 'common_expense', route: '/(tabs)' },
    });

    expect(formatNotification({
      type: 'common_expense', transactionId: 't5', actorName: 'Ana', label: 'Luz',
      amountMinor: 60_000_00, currencyCode: 'ARS', spentMinor: 160_000_00, budgetMinor: 100_000_00, pct: 160,
    })).toEqual({
      title: 'Tope del hogar superado',
      body: 'Con Luz (ARS 60.000) se pasaron un 60% del tope (ARS 160.000 de ARS 100.000).',
      data: { type: 'common_expense', route: '/(tabs)' },
    });
  });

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

describe('avisos de gastos comunes y tope del hogar', () => {
  test('avisa a los demás en cada gasto común con el % del tope, y también a quien carga desde 75%', async () => {
    const today = todayIn('America/Argentina/Buenos_Aires', new Date());
    // Apagamos avisos para Caro; Ana y Beto los tienen prendidos.
    await asOwner((tx) => tx`update public.household_members set notifications_enabled = false where user_id = ${CARO}`);
    await call(ANA, 'setBudget', { amountMinor: 100_000, currencyCode: 'ARS', thresholds: [75, 90, 100] });

    const [method] = await asOwner((tx) => tx<{ id: string }[]>`
      select id from public.payment_methods where household_id = ${CASA} and payer_member_id is null limit 1`);
    const [cat] = await asOwner((tx) => tx<{ id: string }[]>`
      select id from public.categories where household_id = ${CASA} limit 1`);

    // 50%: Ana carga un gasto común -> avisa solo a Beto (no a Ana ni a Caro que tiene avisos apagados).
    const firstId = crypto.randomUUID();
    const first = (await call(ANA, 'createPurchase', {
      id: firstId,
      concept: 'Súper 1',
      amount: { kind: 'total', minor: 50_000 },
      currencyCode: 'ARS',
      purchasedOn: today,
      methodId: method!.id,
      categoryId: cat!.id,
      split: { scope: 'common' },
    })) as { purchaseId: string; version: number };
    const after50 = await pendingOutbox();
    expect(after50.map((r) => ({ user: r.user_id, type: r.payload.type, pct: r.payload.pct, label: r.payload.label }))).toEqual([
      { user: BETO, type: 'common_expense', pct: 50, label: 'Súper 1' },
    ]);

    // +30% -> 80% (>= 75%): avisa tanto a Beto como a Ana (creadora).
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
    const after80 = await pendingOutbox();
    const secondBatch = after80.slice(1).map((r) => ({ user: r.user_id, pct: r.payload.pct, label: r.payload.label }));
    expect(secondBatch).toEqual([
      { user: ANA, pct: 80, label: 'Súper 2' },
      { user: BETO, pct: 80, label: 'Súper 2' },
    ]);

    // Editar un gasto ya cargado no genera otro aviso.
    await call(ANA, 'updatePurchase', {
      purchaseId: first.purchaseId,
      version: first.version,
      scope: 'this',
      installmentNumber: 1,
      changes: { concept: 'Súper 1 editado' },
    });
    expect((await pendingOutbox()).length).toBe(after80.length);

    // Un gasto personal no genera aviso.
    const [anaMember] = await asOwner((tx) => tx<{ id: string }[]>`
      select id from public.household_members where household_id = ${CASA} and user_id = ${ANA}`);
    await call(ANA, 'createPurchase', {
      id: crypto.randomUUID(),
      concept: 'Café propio',
      amount: { kind: 'total', minor: 5_000 },
      currencyCode: 'ARS',
      purchasedOn: today,
      methodId: method!.id,
      categoryId: cat!.id,
      split: { scope: 'personal', memberId: anaMember!.id },
    });
    expect((await pendingOutbox()).length).toBe(after80.length);
  });
});

describe('avisos según la configuración del hogar', () => {
  async function load(concept: string, minor: number, extra: Record<string, unknown> = {}, methodId?: string) {
    const [method] = await asOwner((tx) => tx<{ id: string }[]>`
      select id from public.payment_methods where household_id = ${CASA} and payer_member_id is null limit 1`);
    const [cat] = await asOwner((tx) => tx<{ id: string }[]>`
      select id from public.categories where household_id = ${CASA} limit 1`);
    await call(ANA, 'createPurchase', {
      id: crypto.randomUUID(), concept, amount: { kind: 'perInstallment' in extra ? 'perInstallment' : 'total', minor }, currencyCode: 'ARS',
      purchasedOn: todayIn('America/Argentina/Buenos_Aires', new Date()), methodId: methodId ?? method!.id, categoryId: cat!.id,
      split: { scope: 'common' }, ...extra,
    });
  }

  test('quien carga recibe el aviso desde el primer umbral del hogar, no desde un número fijo', async () => {
    await call(ANA, 'setBudget', { amountMinor: 100_000, currencyCode: 'ARS', thresholds: [40, 60] });
    await load('Súper', 50_000);
    const rows = await pendingOutbox();
    expect(rows.map((r) => r.user_id).sort()).toEqual([ANA, BETO, CARO].sort());
    expect(rows[0]!.payload).toMatchObject({ pct: 50, thresholds: [40, 60] });
  });

  test('una compra que arranca en la cuota 3 avisa una sola vez', async () => {
    const [debit] = await asOwner((tx) => tx<{ id: string }[]>`
      insert into public.payment_methods (household_id, name, payer_member_id, allows_installments)
      values (${CASA}, 'Débito', (select id from public.household_members where user_id = ${ANA}), true) returning id`);
    await load('Heladera', 10_000, { installments: { count: 6, first: 3 } }, debit!.id);
    const rows = await pendingOutbox();
    expect(rows.map((r) => r.user_id).sort()).toEqual([BETO, CARO].sort());
    expect(rows[0]!.payload).toMatchObject({ label: 'Heladera' });
  });

  test('el título según cuán cerca del tope sale de los umbrales del hogar', () => {
    const title = (pct: number, thresholds: number[]) => formatNotification({
      type: 'common_expense', transactionId: 't', actorName: 'Ana', label: 'Súper', amountMinor: 1_000, currencyCode: 'ARS',
      spentMinor: pct * 10, budgetMinor: 1_000, pct, thresholds,
    }).title;
    expect(title(50, [40, 60])).toBe('Te estás acercando al tope del mes');
    expect(title(65, [40, 60])).toBe('Cuidado, estás muy cerca del tope');
    expect(title(80, [90])).toBe('Nuevo gasto común');
    expect(title(95, [90])).toBe('Te estás acercando al tope del mes');
    expect(title(100, [40, 60])).toBe('Tope del hogar alcanzado');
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
  async function dueStatement() {
    const [anaMember] = await asOwner((tx) => tx<{ id: string }[]>`
      select id from public.household_members where user_id = ${ANA}`);
    const [cycle] = await asOwner((tx) => tx<{ id: string }[]>`
      select id from public.billing_cycles where household_id = ${CASA} limit 1`);
    const [method] = await asOwner((tx) => tx<{ id: string }[]>`
      insert into public.payment_methods (household_id, name, payer_member_id, closing_rule, due_rule)
      values (${CASA}, 'Visa', ${anaMember!.id}, '{"kind":"day_of_month","day":10}'::jsonb, '{"kind":"day_of_month","day":20}'::jsonb)
      returning id`);
    await asOwner((tx) => tx`
      insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on, status)
      values (${CASA}, ${method!.id}, ${cycle!.id}, '2026-12-01', '2026-12-10', 'estimated')`);
  }

  test('el aviso de cierre espera a que sea de día en la zona del hogar', async () => {
    await dueStatement();
    // 03:00 y 22:00 en Buenos Aires: de noche no se avisa.
    expect(await asOwner((tx) => enqueueDueStatements(tx, new Date('2026-12-05T06:00:00Z')))).toBe(0);
    expect(await asOwner((tx) => enqueueDueStatements(tx, new Date('2026-12-06T01:00:00Z')))).toBe(0);
    expect(await asOwner((tx) => enqueueDueStatements(tx, new Date('2026-12-05T12:00:00Z')))).toBe(1);
  });

  test('dos despachos a la vez no mandan dos veces, y lo que falla queda pendiente', async () => {
    await dueStatement();
    await asOwner((tx) => tx`insert into public.push_tokens (token, user_id, platform) values ('ExponentPushToken[a]', ${ANA}, 'android')`);
    const now = new Date('2026-12-05T12:00:00Z');
    await asOwner((tx) => enqueueDueStatements(tx, now));

    await expect(asOwner((tx) => dispatchOutbox(tx, async () => { throw new Error('sin red'); }, { now }))).rejects.toThrow('sin red');
    expect((await pendingOutbox()).map((r) => r.sent_at)).toEqual([null]);

    let sends = 0;
    await asOwner((tx) => dispatchOutbox(tx, async (messages) => {
      sends += 1;
      const other = await dispatchOutbox(tx, async () => { sends += 1; return []; }, { now });
      expect(other.processed).toBe(0);
      return messages.map(() => ({ status: 'ok' as const, id: 't' }));
    }, { now }));
    expect(sends).toBe(1);
  });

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
