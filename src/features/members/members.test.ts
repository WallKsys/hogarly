import { canDropRole, exitBlockers, type Member } from '@/features/members/members';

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
  expect(exitBlockers(beto, all, 'percentage')).toEqual(['wards', 'share']);
  expect(exitBlockers(beto, all, 'equal')).toEqual(['wards']);
  expect(exitBlockers(ana, all, 'equal')).toEqual(['lastAdmin']);
  expect(exitBlockers(abuela, all, 'percentage')).toEqual([]);
});

test('en partes iguales, la única persona que participa no puede salir', () => {
  const ana = member('ana', { role: 'admin', weight: 0 });
  const beto = member('beto', { weight: 1 });
  expect(exitBlockers(beto, [ana, beto], 'equal')).toEqual(['share']);
});
