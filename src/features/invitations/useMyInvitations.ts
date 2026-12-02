import { useQuery } from '@tanstack/react-query';
import { createContext, use } from 'react';
import { fetchMyInvitations, myInvitationsKey } from '@/features/invitations/api';

/**
 * Al volver a la app se relee solo si se está mirando "Te invitaron": en la creación, una
 * invitación nueva sacaría a alguien de lo que está escribiendo.
 */
export function useMyInvitations(userId: string | null, enabled: boolean, creatingMine: boolean) {
  return useQuery({
    queryKey: myInvitationsKey(userId), queryFn: fetchMyInvitations, enabled: enabled && userId !== null,
    staleTime: Infinity,
    refetchOnWindowFocus: (query) => (!creatingMine && query.state.data?.length ? 'always' : false),
  });
}

export const SearchInvitationsContext = createContext<() => void>(() => {});
export const useSearchInvitations = () => use(SearchInvitationsContext);
