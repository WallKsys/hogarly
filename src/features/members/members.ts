import type { SplitBasis } from '@/domain/split';

export type Member = {
  id: string;
  name: string;
  kind: 'person' | 'fund';
  /** `null`: no usa la app. */
  userId: string | null;
  role: 'admin' | 'member';
  guardianId: string | null;
  /** Como en la base: 1 o 0 en partes iguales; 0 a 100 en porcentajes. */
  weight: number;
};

export type ExitBlocker = 'lastAdmin' | 'wards' | 'share';

const admins = (all: Member[]) => all.filter((m) => m.role === 'admin');

export function canDropRole(member: Member, all: Member[]): boolean {
  return member.role === 'admin' && admins(all).length > 1;
}

/** Lo que falta resolver antes de que alguien salga. La base lo vuelve a controlar. */
export function exitBlockers(member: Member, all: Member[], basis: SplitBasis): ExitBlocker[] {
  const blockers: ExitBlocker[] = [];
  if (member.role === 'admin' && !canDropRole(member, all)) blockers.push('lastAdmin');
  if (all.some((m) => m.guardianId === member.id)) blockers.push('wards');
  const othersWeight = all.filter((m) => m.id !== member.id).reduce((sum, m) => sum + m.weight, 0);
  if (basis === 'percentage' ? member.weight > 0 : member.weight > 0 && othersWeight === 0) blockers.push('share');
  return blockers;
}
