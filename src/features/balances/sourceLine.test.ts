import type { BalanceLine } from '@/features/balances/api';
import { sourceLine } from '@/features/balances/sourceLine';

const NAMES: Record<string, string> = { ana: 'Ana', beto: 'Beto', dani: 'Dani' };
const line = (amountMinor: number, kind: BalanceLine['kind'] = 'expense'): BalanceLine => ({
  kind, amountMinor, currencyCode: 'ARS', purchaseId: 'p1', paymentId: null, occurredOn: '2026-12-12', concept: 'Heladera',
  installmentNumber: 1, installmentCount: 1, pending: false,
});
/** La fecha viaja con espacios que no se cortan; para comparar el texto se leen como comunes. */
const plain = (r: ReturnType<typeof sourceLine>) => ({ ...r, detail: r.detail.replace(/\u00a0/g, ' ') });
const see = (l: BalanceLine, total: number, over: { memberId?: string; otherId?: string; meId?: string } = {}) =>
  plain(sourceLine(l, { memberId: 'ana', otherId: 'beto', meId: 'ana', total, today: '2026-12-12', nameOf: (id) => NAMES[id]!, ...over }));

// `amountMinor` positivo: `memberId` debe. Arriba se ve el total sin signo: lo que le suma va sin signo.
test('me deben: lo que pagué suma y es su parte', () => {
  expect(see(line(-4200), -1600)).toEqual({ shownMinor: 4200, detail: 'Su parte · pagaste vos · 12 dic' });
});

test('me deben: lo que pagó la otra persona resta y es mi parte', () => {
  expect(see(line(2600), -1600)).toEqual({ shownMinor: -2600, detail: 'Tu parte · pagó Beto · 12 dic' });
});

test('debo: los signos se dan vuelta', () => {
  expect(see(line(2600), 1600)).toEqual({ shownMinor: 2600, detail: 'Tu parte · pagó Beto · 12 dic' });
  expect(see(line(-1000), 1600)).toEqual({ shownMinor: -1000, detail: 'Su parte · pagaste vos · 12 dic' });
});

test('a mano: se lee como si me debieran', () => {
  expect(see(line(500), 0).shownMinor).toBe(-500);
});

test('un reintegro dice quién lo cobró, en los dos sentidos', () => {
  // Lo cobré yo: la parte es de Beto y le baja lo que me debe.
  expect(see(line(300, 'refund'), -1000)).toEqual({ shownMinor: -300, detail: 'Reintegro · Su parte · cobraste vos · 12 dic' });
  expect(see(line(-300, 'refund'), -1000)).toEqual({ shownMinor: 300, detail: 'Reintegro · Tu parte · cobró Beto · 12 dic' });
});

test('mirando a alguien a cargo se nombra a cada uno', () => {
  const dani = { memberId: 'dani' };
  expect(see(line(2600), 2600, dani).detail).toBe('Parte de Dani · pagó Beto · 12 dic');
  expect(see(line(-2600), -2600, dani).detail).toBe('Parte de Beto · pagó Dani · 12 dic');
  // Y si la otra persona soy yo, "tu" y "vos".
  expect(see(line(2600), 2600, { memberId: 'dani', otherId: 'ana' }).detail).toBe('Parte de Dani · pagaste vos · 12 dic');
  expect(see(line(-2600), -2600, { memberId: 'dani', otherId: 'ana' }).detail).toBe('Tu parte · pagó Dani · 12 dic');
});

test('un pago solo dice el día', () => {
  expect(see(line(-3000, 'payment'), 1000)).toEqual({ shownMinor: -3000, detail: '12 dic' });
});

test('lo de otro año dice el año', () => {
  expect(see({ ...line(-100), occurredOn: '2025-12-03' }, -100).detail).toBe('Su parte · pagaste vos · 3 dic 2025');
  expect(see({ ...line(-100, 'payment'), occurredOn: '2025-12-03' }, 100).detail).toBe('3 dic 2025');
});

test('el día y el mes no se separan al pasar de renglón', () => {
  const view = { memberId: 'ana', otherId: 'beto', meId: 'ana', total: -100, today: '2026-12-12', nameOf: (id: string) => NAMES[id]! };
  expect(sourceLine(line(-100), view).detail).toContain('12\u00a0dic');
  expect(sourceLine({ ...line(-100), occurredOn: '2025-12-03' }, view).detail).toContain('3\u00a0dic\u00a02025');
});
