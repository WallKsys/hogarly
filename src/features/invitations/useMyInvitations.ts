import { useQuery } from '@tanstack/react-query';
import { createContext, use } from 'react';
import { fetchMyInvitations, myInvitationsKey } from '@/features/invitations/api';

/** No se relee sola: una invitación nueva no puede sacar a alguien de la creación a medio escribir. */
export function useMyInvitations(userId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: myInvitationsKey(userId), queryFn: fetchMyInvitations, enabled: enabled && userId !== null,
    staleTime: Infinity, refetchOnWindowFocus: false,
  });
}

export const SearchInvitationsContext = createContext<() => void>(() => {});
export const useSearchInvitations = () => use(SearchInvitationsContext);
