import { useQuery } from '@tanstack/react-query';
import type { PayParty } from '@/domain/payments';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchFormerMembers, formerKey } from '@/features/balances/api';
import { useMembers } from '@/features/members/useMembers';

export type Person = PayParty & { name: string };

/** Quien llama y todas las personas con nombre: las del hogar y las que ya no están (sus saldos siguen). */
export function useRoster() {
  const { userId } = useSession();
  const { me, query: members } = useMembers();
  const former = useQuery({ queryKey: formerKey(userId), queryFn: fetchFormerMembers });
  const people: Person[] = [
    ...(members.data?.members ?? []).map((m) => ({ id: m.id, name: m.name, guardianId: m.guardianId, userId: m.userId, active: true })),
    ...(former.data ?? []).map((m) => ({ id: m.id, name: m.name, guardianId: m.guardianId, userId: null, active: false })),
  ];
  return { me, members, people, former: former.data ?? [], formerQuery: former };
}
