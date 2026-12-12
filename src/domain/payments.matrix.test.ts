// Todas las combinaciones de quién paga, quién cobra y quién mira, en hogares de distinta composición. Las reglas de
// abajo se tienen que cumplir en todas; la tabla dice, caso por caso, lo que la app tiene que dejar hacer.
import { isPayerSide, paymentActions, registration, type PayParty } from './payments.ts';

const person = (id: string, over: Partial<PayParty> = {}): PayParty => ({ id, userId: `u-${id}`, active: true, guardianId: null, ...over });
const ward = (id: string, guardianId: string) => person(id, { userId: null, guardianId });
const yo = person('yo');
const otro = person('otro');
const wards = [ward('mio', 'yo'), ward('mio2', 'yo'), ward('suyo', 'otro'), person('seFue', { active: false, guardianId: 'yo' })];

const HOMES: Record<string, PayParty[]> = {
  'solo yo y gente sin app': [yo, ...wards.filter((w) => w.guardianId === 'yo')],
  'dos con app': [yo, otro, ...wards],
  'tres con app': [yo, otro, person('tercero'), ...wards],
};

const pairs = (people: PayParty[]) => people.flatMap((f) => people.filter((t) => t.id !== f.id).map((t) => ({ fromId: f.id, toId: t.id })));
const users = (people: PayParty[]) => people.filter((p) => p.userId !== null && p.active).map((p) => p.id);
const actions = (viewer: string, p: { fromId: string; toId: string }, status: 'pending' | 'confirmed', people: PayParty[]) =>
  paymentActions(viewer, { ...p, status }, people);

describe.each(Object.entries(HOMES))('%s', (_, people) => {
  const all = pairs(people);
  const viewers = users(people);

  test('todo pago por confirmar tiene a alguien que lo pueda confirmar', () => {
    for (const p of all) expect([p, viewers.some((v) => actions(v, p, 'pending', people).includes('confirm'))]).toEqual([p, true]);
  });

  test('quien cobra y usa la app siempre puede confirmar, y lo que carga como recibido nace confirmado', () => {
    for (const p of all.filter((x) => viewers.includes(x.toId))) {
      expect([p, actions(p.toId, p, 'pending', people).includes('confirm')]).toEqual([p, true]);
      expect([p, registration(p.toId, p.fromId, p.toId, people)]).toEqual([p, 'confirmed']);
    }
  });

  test('nadie confirma en nombre de otro una deuda propia si hay alguien más que pueda', () => {
    for (const p of all) {
      for (const v of viewers.filter((x) => x !== p.toId && isPayerSide(x, p.fromId, people))) {
        const someoneElse = viewers.some((x) => x !== v && x !== p.fromId && x !== p.toId);
        if (someoneElse) expect([p, v, actions(v, p, 'pending', people).includes('confirm')]).toEqual([p, v, false]);
      }
    }
  });

  test('lo que cada uno puede cargar coincide con lo que después puede hacer', () => {
    for (const p of all) {
      for (const v of viewers) {
        const born = registration(v, p.fromId, p.toId, people);
        const pending = actions(v, p, 'pending', people);
        if (born === 'confirmed') expect([p, v, actions(v, p, 'confirmed', people)]).toEqual([p, v, ['undo']]);
        if (born === 'pending') expect([p, v, pending.includes('edit') && pending.includes('cancel')]).toEqual([p, v, true]);
        if (born === null) expect([p, v, pending.includes('edit') || pending.includes('cancel')]).toEqual([p, v, false]);
      }
    }
  });
});

test('la tabla, en un hogar de tres con app', () => {
  const people = HOMES['tres con app']!;
  const row = (fromId: string, toId: string) => {
    const born = (status: 'pending' | 'confirmed') => users(people).filter((v) => registration(v, fromId, toId, people) === status).join(',');
    const confirm = users(people).filter((v) => actions(v, { fromId, toId }, 'pending', people).includes('confirm')).join(',');
    return `${fromId}>${toId}: pendiente=${born('pending')} recibido=${born('confirmed')} confirma=${confirm}`;
  };
  expect([
    row('yo', 'otro'), row('otro', 'yo'), row('mio', 'yo'), row('yo', 'mio'), row('otro', 'mio'),
    row('mio', 'otro'), row('mio', 'mio2'), row('suyo', 'mio'), row('seFue', 'yo'), row('yo', 'seFue'),
  ]).toEqual([
    'yo>otro: pendiente=yo recibido=otro confirma=otro',
    'otro>yo: pendiente=otro recibido=yo confirma=yo',
    'mio>yo: pendiente= recibido=yo confirma=yo',
    'yo>mio: pendiente=yo recibido= confirma=otro,tercero',
    'otro>mio: pendiente=otro recibido=yo confirma=yo',
    'mio>otro: pendiente=yo recibido=otro confirma=otro',
    'mio>mio2: pendiente=yo recibido= confirma=otro,tercero',
    'suyo>mio: pendiente=otro recibido=yo confirma=yo',
    'seFue>yo: pendiente= recibido=yo confirma=yo',
    'yo>seFue: pendiente=yo recibido= confirma=otro,tercero',
  ]);
});
