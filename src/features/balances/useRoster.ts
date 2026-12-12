import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchFormerMembers, formerKey } from '@/features/balances/api';
import { useMembers } from '@/features/members/useMembers';

export type Person = { id: string; name: string; guardianId: string | null };

/** Quien llama y todas las personas con nombre: las del hogar y las que ya no están (sus saldos siguen). */
export function useRoster() {
  const { userId } = useSession();
  const { me, query: members } = useMembers();
  const former = useQuery({ queryKey: formerKey(userId), queryFn: fetchFormerMembers });
  const people: Person[] = [...(members.data?.members ?? []), ...(former.data ?? [])].map((m) => ({ id: m.id, name: m.name, guardianId: m.guardianId }));
  return { me, members, people, former: former.data ?? [] };
}
