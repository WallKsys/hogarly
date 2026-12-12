import { netHeading } from '@/features/balances/net';
import { es } from '@/i18n/es';

const pairs = (...owed: number[]) => owed.map((owedMinor) => ({ owedMinor }));

test('suma a favor, en contra, sin deudas y cero con deudas cruzadas', () => {
  expect(netHeading(pairs(-3000, 1000), null)).toEqual({ title: es.balances.net.owed, minor: 2000 });
  expect(netHeading(pairs(3000, -1000), null)).toEqual({ title: es.balances.net.owe, minor: 2000 });
  expect(netHeading(pairs(0), null)).toEqual({ title: es.balances.net.settled, minor: null });
  expect(netHeading(pairs(), null)).toEqual({ title: es.balances.net.settled, minor: null });
  expect(netHeading(pairs(1000, -1000), null)).toEqual({ title: es.balances.net.even, minor: null });
});

test('mirando a alguien a cargo, habla de esa persona', () => {
  expect(netHeading(pairs(-10), 'Fondo').title).toBe(es.balances.net.owedFor('Fondo'));
  expect(netHeading(pairs(10), 'Fondo').title).toBe(es.balances.net.oweFor('Fondo'));
  expect(netHeading(pairs(), 'Fondo').title).toBe(es.balances.net.settledFor('Fondo'));
  expect(netHeading(pairs(10, -10), 'Fondo').title).toBe(es.balances.net.evenFor('Fondo'));
});
