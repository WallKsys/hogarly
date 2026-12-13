// Pruebas de integración de delete-account contra PostgreSQL local.
import { todayIn } from '@/domain/dateRule.ts';
import { parseCall, runCall } from '../api/ops/index.ts';
import { ANA, asMember, asOwner, BETO, CARO, seedHome } from '../api/test/harness.ts';
import { deleteAccountInTx } from './deleteAccount.ts';

const CASA = '10000000-0000-0000-0000-000000000000';

beforeEach(() => seedHome());

const call = (userId: string, op: string, input: unknown, now = new Date()) =>
  asMember(userId, (ctx) => runCall(ctx, parseCall({ op, input })), { now, keep: true });

test('cuando quedan otros registrados: promueve al más antiguo, borra gastos solo suyos y conserva los compartidos', async () => {
  const today = todayIn('America/Argentina/Buenos_Aires', new Date());
  const members = await asOwner((tx) => tx<{ id: string; user_id: string | null }[]>`
    select id, user_id from public.household_members where household_id = ${CASA}`);
  const anaMemberId = members.find((m) => m.user_id === ANA)!.id;

  const [method] = await asOwner((tx) => tx<{ id: string }[]>`
    select id from public.payment_methods where household_id = ${CASA} and payer_member_id is null limit 1`);
  const [cat] = await asOwner((tx) => tx<{ id: string }[]>`
    select id from public.categories where household_id = ${CASA} limit 1`);

  // Gasto común (debe quedar en el historial del hogar).
  const commonId = crypto.randomUUID();
  await call(ANA, 'createPurchase', {
    id: commonId,
    concept: 'Supermercado común',
    amount: { kind: 'total', minor: 20_000 },
    currencyCode: 'ARS',
    purchasedOn: today,
    methodId: method!.id,
    categoryId: cat!.id,
    split: { scope: 'common' },
  });

  // Gasto personal solo de Ana (debe borrarse al borrar su cuenta).
  const soloId = crypto.randomUUID();
  await call(ANA, 'createPurchase', {
    id: soloId,
    concept: 'Café solo de Ana',
    amount: { kind: 'total', minor: 5_000 },
    currencyCode: 'ARS',
    purchasedOn: today,
    methodId: method!.id,
    categoryId: cat!.id,
    split: { scope: 'personal', memberId: anaMemberId },
  });

  // Token push de Ana (debe borrarse).
  await asOwner((tx) => tx`insert into public.push_tokens (token, user_id, platform) values ('ExponentPushToken[ana]', ${ANA}, 'android')`);

  // Le deben su parte del súper y no hay otra persona que administre: se borra aceptando el aviso.
  const res = await asOwner((tx) => deleteAccountInTx(tx, ANA, new Date(), { allowBalance: true }));
  expect(res).toEqual({ householdDeleted: false, deletedSoloPurchases: 1 });

  // Ana queda inactiva, sin user_id y sin push tokens.
  const [anaRow] = await asOwner((tx) => tx<{ status: string; user_id: string | null; split_weight: number; notifications_enabled: boolean }[]>`
    select status, user_id, split_weight::float8 as split_weight, notifications_enabled
      from public.household_members where id = ${anaMemberId}`);
  expect(anaRow).toEqual({ status: 'inactive', user_id: null, split_weight: 0, notifications_enabled: false });

  const tokens = await asOwner((tx) => tx`select token from public.push_tokens where user_id = ${ANA}`);
  expect(tokens).toEqual([]);

  // Queda al menos un admin activo (Beto o Caro).
  const activeAdmins = await asOwner((tx) => tx<{ user_id: string }[]>`
    select user_id from public.household_members where household_id = ${CASA} and status = 'active' and role = 'admin'`);
  expect(activeAdmins.length).toBeGreaterThanOrEqual(1);
  expect(activeAdmins.some((a) => a.user_id === BETO || a.user_id === CARO)).toBe(true);

  // El gasto común sigue existiendo y el personal solo de Ana se borró.
  const remainingPurchases = await asOwner((tx) => tx<{ id: string }[]>`
    select id from public.purchases where id = any(${[commonId, soloId]}::uuid[])`);
  expect(remainingPurchases.map((p) => p.id)).toEqual([commonId]);
});

test('cuando es el único registrado del hogar, borra el hogar completo', async () => {
  await asOwner((tx) => tx`
    update public.household_members
       set status = 'inactive', user_id = null, split_weight = 0
     where household_id = ${CASA} and user_id in (${BETO}, ${CARO})`);
  await asOwner((tx) => tx`
    update public.household_members set split_weight = 1 where household_id = ${CASA} and user_id = ${ANA}`);

  const res = await asOwner((tx) => deleteAccountInTx(tx, ANA));
  expect(res).toEqual({ householdDeleted: true, deletedSoloPurchases: 0 });

  const homes = await asOwner((tx) => tx`select id from public.households where id = ${CASA}`);
  expect(homes).toEqual([]);
});

test('usuario sin hogar activo solo limpia tokens', async () => {
  const orphanId = '00000000-0000-0000-0000-0000000000f9';
  await asOwner((tx) => tx`
    insert into auth.users (id, email) values (${orphanId}, 'sin-hogar@example.com') on conflict do nothing`);
  await asOwner((tx) => tx`
    insert into public.push_tokens (token, user_id, platform) values ('ExponentPushToken[orphan]', ${orphanId}, 'android')`);

  const res = await asOwner((tx) => deleteAccountInTx(tx, orphanId));
  expect(res).toEqual({ householdDeleted: false, deletedSoloPurchases: 0 });

  const tokens = await asOwner((tx) => tx`select token from public.push_tokens where user_id = ${orphanId}`);
  expect(tokens).toEqual([]);
});

describe('con saldos, borrar la cuenta sigue la misma regla que salir', () => {
  const member = async (userId: string) => (await asOwner((tx) => tx<{ id: string }[]>`
    select id from public.household_members where household_id = ${CASA} and user_id = ${userId}`))[0]!.id;

  async function owe(debtor: string, creditor: string) {
    const [cat] = await asOwner((tx) => tx<{ id: string }[]>`select id from public.categories where household_id = ${CASA} limit 1`);
    const [method] = await asOwner((tx) => tx<{ id: string }[]>`
      select id from public.payment_methods where household_id = ${CASA} and payer_member_id is null limit 1`);
    await call(creditor, 'createPurchase', {
      id: crypto.randomUUID(), concept: 'Préstamo', amount: { kind: 'total', minor: 5_000 }, currencyCode: 'ARS',
      purchasedOn: todayIn('America/Argentina/Buenos_Aires', new Date()), methodId: method!.id, categoryId: cat!.id,
      split: { scope: 'personal', memberId: await member(debtor) },
    });
  }

  const attempt = async (userId: string, allowBalance?: boolean) => {
    try {
      await asOwner((tx) => tx.savepoint((sp) => deleteAccountInTx(sp, userId, new Date(), { allowBalance })));
      return 'ok';
    } catch (e) {
      return (e as { data?: { reason?: string } }).data?.reason ?? String(e);
    }
  };

  test('si hay un administrador ajeno a la deuda, no se puede ni con el aviso aceptado', async () => {
    await owe(CARO, BETO); // Ana administra y no participa.
    expect(await attempt(CARO)).toBe('has_balance');
    expect(await attempt(CARO, true)).toBe('has_balance');
  });

  test('si no hay ninguno, avisa y deja borrar al aceptar', async () => {
    await owe(BETO, ANA); // La única que administra es la acreedora.
    expect(await attempt(BETO)).toBe('has_balance');
    expect(await attempt(BETO, true)).toBe('ok');
  });

  test('con los saldos apagados en el hogar no se mira', async () => {
    await owe(CARO, BETO);
    await asOwner((tx) => tx`update public.households set settlement_enabled = false where id = ${CASA}`);
    expect(await attempt(CARO)).toBe('ok');
  });
});
