// Los pagos: registrar, confirmar, rechazar, cancelar, editar y deshacer, y qué le pasa al saldo en cada paso.
// Hogar de seedHome: Ana (admin), Beto (privado: el hogar es cerrado), Caro; Abuela y Fondo a cargo de Ana.
import { addDays, todayIn } from '@/domain/dateRule.ts';
import { ANA, asMember, asOwner, BETO, CARO, seedHome } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';

const NOW = new Date();
const TODAY = todayIn('America/Argentina/Buenos_Aires', NOW);
const [A, B, C, ABUELA, FONDO] = ['1a', '1b', '1c', '1d', '1e'].map((p) => `${p}000000-0000-0000-0000-000000000000`) as [string, string, string, string, string];
const PAY = '9a000000-0000-4000-8000-000000000001';

beforeEach(seedHome);

const call = async <T = { version: number }>(user: string, op: string, input: unknown) =>
  asMember(user, async (ctx) => runCall(ctx, parseCall({ op, input })), { now: NOW, keep: true }) as Promise<T>;
const register = (user: string, fromId: string, toId: string, over: Record<string, unknown> = {}) =>
  call<{ paymentId: string; version: number; status: string }>(user, 'registerPayment', { id: PAY, fromId, toId, amount: 1000, paidOn: TODAY, ...over });
const balances = (user: string) => asMember(user, async ({ tx }) => Object.fromEntries(
  (await tx`select other_member_id as other, owed_minor::int as owed from public.my_balances()`).map((r) => [r.other, r.owed])), { now: NOW });
const saved = () => asOwner(async (tx) => (await tx`
  select status::text, amount_minor::int as amount, note, rejection_note as rejection, version, resolved_by_member_id as "by",
         resolved_on_behalf as "onBehalf", resolved_by_payer as "byPayer", resolved_at is not null as resolved
    from public.settlement_payments where id = ${PAY}`)[0]);

test('quien paga registra y no cambia el saldo; al confirmar baja, y al deshacer vuelve', async () => {
  expect(await register(BETO, B, A, { note: 'transferencia' })).toEqual({ paymentId: PAY, version: 1, status: 'pending' });
  expect(await balances(BETO)).toEqual({});

  expect(await call(ANA, 'confirmPayment', { paymentId: PAY, version: 1 })).toEqual({ version: 2 });
  expect(await balances(BETO)).toEqual({ [A]: -1000 });
  expect(await saved()).toMatchObject({ status: 'confirmed', by: A, onBehalf: false, byPayer: false, resolved: true });

  expect(await call(ANA, 'undoConfirmation', { paymentId: PAY, version: 2 })).toEqual({ version: 3 });
  expect(await balances(BETO)).toEqual({});
  expect(await saved()).toMatchObject({ status: 'pending', by: null, resolved: false });
});

test('quien cobra carga un pago recibido y nace confirmado', async () => {
  expect(await register(ANA, B, A)).toEqual({ paymentId: PAY, version: 1, status: 'confirmed' });
  expect(await saved()).toMatchObject({ status: 'confirmed', by: A, onBehalf: false, byPayer: false, resolved: true });
  expect(await balances(BETO)).toEqual({ [A]: -1000 });
});

test('reenviar el mismo registro no duplica', async () => {
  await register(BETO, B, A, { note: 'efectivo' });
  expect(await register(BETO, B, A, { note: 'efectivo' })).toEqual({ paymentId: PAY, version: 1, status: 'pending' });
  expect(await saved()).toMatchObject({ amount: 1000, version: 1 });
});

// Se perdió la respuesta, se corrigió el monto y se volvió a guardar.
test('reenviar con otros datos corrige el pago que ya había entrado', async () => {
  await register(BETO, B, A);
  expect(await register(BETO, B, A, { amount: 9999, note: 'era más' })).toEqual({ paymentId: PAY, version: 2, status: 'pending' });
  expect(await saved()).toMatchObject({ status: 'pending', amount: 9999, note: 'era más' });
});

test('quien cobró lo carga y lo corrige al reenviar: sigue confirmado', async () => {
  await register(ANA, B, A);
  expect(await register(ANA, B, A, { amount: 700 })).toEqual({ paymentId: PAY, version: 2, status: 'confirmed' });
  expect(await balances(BETO)).toEqual({ [A]: -700 });
});

test('si ya cambió de estado, reenviar otro monto no dice que quedó guardado', async () => {
  const changedState = { key: 'rule', data: { reason: 'payment_state' } };
  await register(BETO, B, A);
  await call(ANA, 'confirmPayment', { paymentId: PAY, version: 1 });
  await expect(register(BETO, B, A, { amount: 9999 })).rejects.toMatchObject(changedState);
  expect(await register(BETO, B, A)).toEqual({ paymentId: PAY, version: 2, status: 'confirmed' });
  await call(ANA, 'undoConfirmation', { paymentId: PAY, version: 2 });
  await call(BETO, 'cancelPayment', { paymentId: PAY, version: 3 });
  await expect(register(BETO, B, A)).rejects.toMatchObject(changedState);
  expect(await saved()).toMatchObject({ status: 'cancelled', amount: 1000 });
});

test('quien paga edita y cancela; rechazar exige nota; ni rechazado ni cancelado cuentan', async () => {
  await register(BETO, B, A);
  expect(await call(BETO, 'updatePayment', { paymentId: PAY, version: 1, amount: 1500, paidOn: TODAY, note: 'corregido' })).toEqual({ version: 2 });
  await expect(call(ANA, 'confirmPayment', { paymentId: PAY, version: 1 })).rejects.toMatchObject({ key: 'stale' });
  await expect(call(ANA, 'rejectPayment', { paymentId: PAY, version: 2, note: '  ' })).rejects.toMatchObject({ key: 'bad_input' });
  expect(await call(ANA, 'rejectPayment', { paymentId: PAY, version: 2, note: 'No llegó' })).toEqual({ version: 3 });
  expect(await saved()).toMatchObject({ status: 'rejected', rejection: 'No llegó', amount: 1500, note: 'corregido', by: A });
  expect(await balances(BETO)).toEqual({});
  await expect(call(ANA, 'confirmPayment', { paymentId: PAY, version: 3 })).rejects.toMatchObject({ key: 'rule', data: { reason: 'payment_state' } });
});

test('cancelar es del que paga, mientras está pendiente', async () => {
  await register(BETO, B, A);
  await expect(call(ANA, 'cancelPayment', { paymentId: PAY, version: 1 })).rejects.toMatchObject({ key: 'no_permission' });
  expect(await call(BETO, 'cancelPayment', { paymentId: PAY, version: 1 })).toEqual({ version: 2 });
  expect(await saved()).toMatchObject({ status: 'cancelled' });
  await expect(call(ANA, 'confirmPayment', { paymentId: PAY, version: 2 })).rejects.toMatchObject({ key: 'rule' });
});

test('un tercero no lo ve en un hogar cerrado, y en uno abierto no puede tocarlo ni cargarlo', async () => {
  await register(BETO, B, A);
  await expect(call(CARO, 'confirmPayment', { paymentId: PAY, version: 1 })).rejects.toMatchObject({ key: 'not_found' });
  await asOwner((tx) => tx`update public.household_members set visibility = 'open' where id = ${B}`);
  await expect(call(CARO, 'confirmPayment', { paymentId: PAY, version: 1 })).rejects.toMatchObject({ key: 'no_permission' });
  await expect(call(CARO, 'registerPayment', { id: crypto.randomUUID(), fromId: B, toId: A, amount: 1, paidOn: TODAY })).rejects.toMatchObject({ key: 'no_permission' });
});

test('el responsable confirma lo que cobra quien no usa la app, y queda marcado', async () => {
  await register(BETO, B, ABUELA);
  expect(await call(ANA, 'confirmPayment', { paymentId: PAY, version: 1 })).toEqual({ version: 2 });
  expect(await saved()).toMatchObject({ status: 'confirmed', by: A, onBehalf: true, byPayer: false });
});

test('si el responsable es quien paga, confirma otro registrado aunque el hogar sea cerrado', async () => {
  expect(await register(ANA, A, FONDO)).toMatchObject({ status: 'pending' });
  await expect(call(ANA, 'confirmPayment', { paymentId: PAY, version: 1 })).rejects.toMatchObject({ key: 'no_permission' });
  expect(await call(CARO, 'confirmPayment', { paymentId: PAY, version: 1 })).toEqual({ version: 2 });
  expect(await saved()).toMatchObject({ status: 'confirmed', by: C, onBehalf: true, byPayer: false });
});

test('no hay fechas futuras, montos en cero, miembros ajenos, ni pagos a uno mismo', async () => {
  await expect(register(BETO, B, A, { paidOn: addDays(TODAY, 1) })).rejects.toMatchObject({ key: 'rule', data: { reason: 'future_date' } });
  await expect(register(BETO, B, A, { amount: 0 })).rejects.toMatchObject({ key: 'bad_input' });
  await expect(register(BETO, B, B)).rejects.toMatchObject({ key: 'bad_input' });
  await expect(register(BETO, B, '2f000000-0000-0000-0000-000000000000')).rejects.toMatchObject({ key: 'not_found' });
  await register(BETO, B, A);
  await expect(call(BETO, 'updatePayment', { paymentId: PAY, version: 1, amount: 1000, paidOn: addDays(TODAY, 1) })).rejects.toMatchObject({ key: 'rule' });
});

test('con los saldos apagados no se registran pagos', async () => {
  await asOwner((tx) => tx`update public.households set settlement_enabled = false where id = '10000000-0000-0000-0000-000000000000'`);
  await expect(register(BETO, B, A)).rejects.toMatchObject({ key: 'rule', data: { reason: 'settlement_off' } });
});

test('el responsable carga y confirma lo que le paga quien tiene a cargo', async () => {
  expect(await register(ANA, ABUELA, A)).toMatchObject({ status: 'confirmed' });
  expect(await saved()).toMatchObject({ status: 'confirmed', by: A, onBehalf: false, byPayer: false });
  expect(await call(ANA, 'undoConfirmation', { paymentId: PAY, version: 1 })).toEqual({ version: 2 });
  expect(await call(ANA, 'confirmPayment', { paymentId: PAY, version: 2 })).toEqual({ version: 3 });
});

describe('monedas', () => {
  const currency = () => asOwner(async (tx) =>
    (await tx`select currency_code::text as c from public.settlement_payments where id = ${PAY}`)[0]!.c as string);
  const byCurrency = (user: string) => asMember(user, async ({ tx }) => (await tx`
    select currency_code as currency, owed_minor::int as owed from public.my_balances() order by 1`).map((r) => [r.currency, r.owed]), { now: NOW });

  test('sin moneda, el pago nace en la del hogar', async () => {
    await register(BETO, B, A);
    expect(await currency()).toBe('ARS');
  });

  test('un pago en USD confirmado baja solo lo que se debe en USD', async () => {
    await register(ANA, B, A, { currencyCode: 'USD' });
    expect(await currency()).toBe('USD');
    expect(await byCurrency(BETO)).toEqual([['USD', -1000]]);
  });

  test('editar no cambia la moneda, y mandarla es bad_input', async () => {
    await register(BETO, B, A, { currencyCode: 'USD' });
    await expect(call(BETO, 'updatePayment', { paymentId: PAY, version: 1, amount: 1500, paidOn: TODAY, currencyCode: 'ARS' }))
      .rejects.toMatchObject({ key: 'bad_input' });
    await call(BETO, 'updatePayment', { paymentId: PAY, version: 1, amount: 1500, paidOn: TODAY });
    expect(await currency()).toBe('USD');
  });

  test('una moneda que no existe es bad_input', async () => {
    await expect(register(BETO, B, A, { currencyCode: 'XYZ' })).rejects.toMatchObject({ key: 'bad_input' });
  });
});
