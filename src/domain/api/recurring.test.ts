import { contract } from '@/domain/api';

const id = (n: number) => `b000000${n}-0000-4000-8000-000000000000`;
const base = {
  id: id(1), concept: 'Alquiler', categoryId: id(2), methodId: id(3), estimated: 100000,
  dateRule: { kind: 'day_of_month', day: 10 }, autoConfirm: false, split: { scope: 'common' }, startsOn: '2026-12-11',
};
const save = (change: Record<string, unknown> = {}) => contract.saveRecurring.input.safeParse({ ...base, ...change });

describe('saveRecurring', () => {
  test('crear sin versión', () => expect(save().success).toBe(true));
  test('editar con versión, con tarjeta, pagador y fin', () => {
    expect(save({ version: 2, cardId: id(4), paidById: id(5), endsOn: '2027-12-31', autoConfirm: true }).success).toBe(true);
  });
  test('algunas personas con porcentajes', () => {
    expect(save({ split: { scope: 'partial', basis: 'percentage', parts: [{ memberId: id(5), value: 7000 }, { memberId: id(6), value: 3000 }] } }).success).toBe(true);
  });
  test('rechaza concepto vacío, estimación 0 y regla manual', () => {
    expect(save({ concept: '  ' }).success).toBe(false);
    expect(save({ estimated: 0 }).success).toBe(false);
    expect(save({ dateRule: { kind: 'manual' } }).success).toBe(false);
  });
  test('rechaza un fin anterior al inicio y campos de más', () => {
    expect(save({ endsOn: '2026-12-10' }).success).toBe(false);
    expect(save({ extra: 1 }).success).toBe(false);
  });
});

describe('las demás operaciones de fijos', () => {
  test('confirmar con monto y estimación, o sin nada', () => {
    expect(contract.confirmOccurrence.input.safeParse({ occurrenceId: id(1) }).success).toBe(true);
    expect(contract.confirmOccurrence.input.safeParse({ occurrenceId: id(1), amount: 5000, updateEstimate: true }).success).toBe(true);
    expect(contract.confirmOccurrence.input.safeParse({ occurrenceId: id(1), amount: 0 }).success).toBe(false);
  });
  test('saltear y sincronizar aceptan solo lo suyo', () => {
    expect(contract.skipOccurrence.input.safeParse({ occurrenceId: id(1) }).success).toBe(true);
    expect(contract.skipOccurrence.input.safeParse({ occurrenceId: id(1), x: 1 }).success).toBe(false);
    expect(contract.syncRecurring.input.safeParse({}).success).toBe(true);
    expect(contract.syncRecurring.input.safeParse({ x: 1 }).success).toBe(false);
  });
});
