import { isPayerSide, marks, nextStatus, paymentActions, registration, showsRejected, type PaymentStatus, type PayParty } from './payments.ts';

const person = (id: string, over: Partial<PayParty> = {}): PayParty => ({ id, userId: `u-${id}`, active: true, guardianId: null, ...over });
const ana = person('ana');
const beto = person('beto');
const caro = person('caro');
const abuela = person('abuela', { userId: null, guardianId: 'ana' });
const fondo = person('fondo', { userId: null, guardianId: 'ana' });
const ex = person('ex', { active: false, guardianId: 'ana' });
const home = [ana, beto, caro, abuela, fondo, ex];
const pay = (fromId: string, toId: string, status: PaymentStatus = 'pending') => ({ fromId, toId, status });
const can = (me: string, fromId: string, toId: string, status: PaymentStatus = 'pending', people = home) =>
  paymentActions(me, pay(fromId, toId, status), people);

test('las transiciones son las del diseño y nada más', () => {
  const allowed: [Parameters<typeof nextStatus>[0], PaymentStatus, PaymentStatus][] = [
    ['edit', 'pending', 'pending'], ['cancel', 'pending', 'cancelled'], ['confirm', 'pending', 'confirmed'],
    ['reject', 'pending', 'rejected'], ['undo', 'confirmed', 'pending'],
  ];
  for (const action of ['edit', 'cancel', 'confirm', 'reject', 'undo'] as const) {
    for (const status of ['pending', 'confirmed', 'rejected', 'cancelled'] as const) {
      expect([action, status, nextStatus(action, status)]).toEqual([action, status, allowed.find((a) => a[0] === action && a[1] === status)?.[2] ?? null]);
    }
  }
});

test('quien paga edita y cancela mientras está pendiente; quien cobra confirma, rechaza y deshace', () => {
  expect(can('beto', 'beto', 'ana')).toEqual(['edit', 'cancel']);
  expect(can('ana', 'beto', 'ana')).toEqual(['confirm', 'reject']);
  expect(can('ana', 'beto', 'ana', 'confirmed')).toEqual(['undo']);
  expect(can('beto', 'beto', 'ana', 'confirmed')).toEqual([]);
});

test('un tercero no hace nada, tampoco sobre rechazados o cancelados', () => {
  for (const status of ['pending', 'confirmed'] as const) expect(can('caro', 'beto', 'ana', status)).toEqual([]);
  for (const status of ['rejected', 'cancelled'] as const) {
    expect(can('beto', 'beto', 'ana', status)).toEqual([]);
    expect(can('ana', 'beto', 'ana', status)).toEqual([]);
  }
});

test('por quien no usa la app o ya se fue actúa su responsable', () => {
  for (const to of ['abuela', 'ex']) {
    expect(can('ana', 'beto', to)).toEqual(['confirm', 'reject']);
    expect(can('caro', 'beto', to)).toEqual([]);
    expect(marks('ana', 'beto', to, home)).toEqual({ onBehalf: true, byPayer: false });
  }
  expect(can('ana', 'abuela', 'beto')).toEqual(['edit', 'cancel']);
});

test('si el responsable de quien cobra es quien paga, confirma otro registrado', () => {
  expect(can('ana', 'ana', 'fondo')).toEqual(['edit', 'cancel']);
  expect(can('caro', 'ana', 'fondo')).toEqual(['confirm', 'reject']);
  expect(can('beto', 'ana', 'fondo')).toEqual(['confirm', 'reject']);
  expect(registration('ana', 'ana', 'fondo', home)).toBe('pending');
});

test('y si no hay otro registrado, confirma él mismo y queda marcado', () => {
  const alone = [ana, fondo, abuela];
  expect(can('ana', 'ana', 'fondo', 'pending', alone)).toEqual(['edit', 'cancel', 'confirm', 'reject']);
  expect(can('ana', 'ana', 'fondo', 'confirmed', alone)).toEqual(['undo']);
  expect(marks('ana', 'ana', 'fondo', alone)).toEqual({ onBehalf: true, byPayer: true });
  expect(registration('ana', 'ana', 'fondo', alone)).toBe('pending');
});

test('registrar: quien paga lo deja pendiente, quien cobra lo carga confirmado, un tercero no puede', () => {
  expect(registration('beto', 'beto', 'ana', home)).toBe('pending');
  expect(registration('ana', 'beto', 'ana', home)).toBe('confirmed');
  expect(registration('ana', 'beto', 'abuela', home)).toBe('confirmed');
  expect(registration('caro', 'beto', 'ana', home)).toBeNull();
  expect(registration('caro', 'ana', 'fondo', home)).toBeNull();
});

test('el lado que paga es la persona o quien habla por ella', () => {
  expect(isPayerSide('beto', 'beto', home)).toBe(true);
  expect(isPayerSide('ana', 'abuela', home)).toBe(true);
  expect(isPayerSide('ana', 'beto', home)).toBe(false);
});

test('un rechazado se muestra al lado que paga durante 30 días', () => {
  const now = new Date('2026-12-31T12:00:00Z');
  const rejected = (resolvedAt: string | null, status: PaymentStatus = 'rejected') => ({ fromId: 'beto', status, resolvedAt });
  expect(showsRejected('beto', rejected('2026-12-01T12:00:00Z'), home, now)).toBe(true);
  expect(showsRejected('beto', rejected('2026-11-30T12:00:00Z'), home, now)).toBe(false);
  expect(showsRejected('ana', rejected('2026-12-30T12:00:00Z'), home, now)).toBe(false);
  expect(showsRejected('beto', rejected('2026-12-30T12:00:00Z', 'pending'), home, now)).toBe(false);
  expect(showsRejected('beto', rejected(null), home, now)).toBe(false);
});

test('si quien cobra es además el responsable de quien paga, lo confirma él: solo baja lo que le deben', () => {
  for (const from of ['abuela', 'ex']) {
    expect(can('ana', from, 'ana')).toEqual(['edit', 'cancel', 'confirm', 'reject']);
    expect(can('ana', from, 'ana', 'confirmed')).toEqual(['undo']);
    expect(can('caro', from, 'ana')).toEqual([]);
    expect(registration('ana', from, 'ana', home)).toBe('confirmed');
    expect(marks('ana', from, 'ana', home)).toEqual({ onBehalf: false, byPayer: false });
  }
});
