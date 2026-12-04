// Los casos de roles, responsables y salida de 110_members, con los mismos miembros.
import { canBeGuardian, canDropRole, canManage, exitBlockers, payersFor, type Member } from '@/domain/permissions';

const member = (id: string, change: Partial<Member> = {}): Member => ({
  id, name: id, kind: 'person', userId: `u-${id}`, role: 'member', guardianId: null, weight: 0, ...change,
});

test('no se puede quitar el rol al último administrador', () => {
  const ana = member('ana', { role: 'admin' });
  const beto = member('beto', { role: 'admin' });
  expect(canDropRole(ana, [ana, member('caro')])).toBe(false);
  expect(canDropRole(ana, [ana, beto])).toBe(true);
  expect(canDropRole(member('caro'), [ana, beto])).toBe(false);
});

test('explica qué falta para que alguien salga', () => {
  const ana = member('ana', { role: 'admin', weight: 70 });
  const beto = member('beto', { weight: 30 });
  const abuela = member('abuela', { userId: null, guardianId: 'beto' });
  const all = [ana, beto, abuela];
  expect(exitBlockers(beto, all, 'percentage')).toEqual(['has_wards', 'has_share']);
  expect(exitBlockers(beto, all, 'equal')).toEqual(['has_wards']);
  expect(exitBlockers(ana, all, 'equal')).toEqual(['last_admin']);
  expect(exitBlockers(abuela, all, 'percentage')).toEqual([]);
});

test('el fondo a cargo de alguien también lo frena', () => {
  const ana = member('ana', { role: 'admin', weight: 1 });
  const caro = member('caro', { weight: 1 });
  const fondo = member('fondo', { kind: 'fund', userId: null, guardianId: 'caro' });
  expect(exitBlockers(caro, [ana, caro, fondo], 'equal')).toEqual(['has_wards']);
});

test('en partes iguales, la única persona que participa no puede salir', () => {
  const ana = member('ana', { role: 'admin', weight: 0 });
  const beto = member('beto', { weight: 1 });
  expect(exitBlockers(beto, [ana, beto], 'equal')).toEqual(['has_share']);
});

describe('responsables', () => {
  const ana = member('ana', { role: 'admin' });
  const caro = member('caro');
  const abuela = member('abuela', { userId: null, guardianId: 'ana' });
  const fondo = member('fondo', { kind: 'fund', userId: null, guardianId: 'ana' });

  test('de alguien sin la app responde una persona registrada', () => {
    expect(canBeGuardian(ana, { admin: false })).toBe(true);
    expect(canBeGuardian(caro, { admin: false })).toBe(true);
    expect(canBeGuardian(abuela, { admin: false })).toBe(false);
    expect(canBeGuardian(fondo, { admin: false })).toBe(false);
  });

  test('de los pagos de quien sale responde un administrador', () => {
    expect(canBeGuardian(ana, { admin: true })).toBe(true);
    expect(canBeGuardian(caro, { admin: true })).toBe(false);
  });
});

test('quien no administra maneja sus medios y los de quienes tiene a cargo', () => {
  const ana = member('ana', { role: 'admin' });
  const beto = member('beto');
  const nene = member('nene', { userId: null, guardianId: 'beto' });
  const abuela = member('abuela', { userId: null, guardianId: 'ana' });
  const all = [ana, beto, nene, abuela];
  expect(payersFor(beto, all).map((m) => m.id)).toEqual(['beto', 'nene']);
  expect(payersFor(ana, all)).toEqual(all);
  expect(canManage('nene', beto, all)).toBe(true);
  expect(canManage('abuela', beto, all)).toBe(false);
  expect(canManage(null, ana, all)).toBe(true);
});
