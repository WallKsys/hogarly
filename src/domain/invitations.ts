// Invitaciones: en qué quedó cada una y con qué nombre entra quien acepta. La hora entra por
// parámetro (la del servidor): la app no compara fechas. Los imports llevan la extensión porque
// Deno también carga este archivo.

export type InvitationStatus = 'pending' | 'expired' | 'accepted' | 'revoked';
export type InvitationDates = { acceptedAt: Date | null; revokedAt: Date | null; expiresAt: Date };

export function invitationStatus(inv: InvitationDates, now: Date): InvitationStatus {
  if (inv.acceptedAt) return 'accepted';
  if (inv.revokedAt) return 'revoked';
  return inv.expiresAt <= now ? 'expired' : 'pending';
}

/** La fecha que se muestra: cuándo se aceptó o se anuló, o cuándo vence o venció. */
export const statusDate = (inv: InvitationDates): Date => inv.acceptedAt ?? inv.revokedAt ?? inv.expiresAt;

const first40 = (text: string) => Array.from(text).slice(0, 40).join('');

/** Con qué nombre entra: el de su cuenta o, si no tiene, lo que va antes de la @ del email. */
export function initialName(fullName: unknown, email: string): string {
  const name = typeof fullName === 'string' ? first40(fullName.trim()).trim() : '';
  return name || first40(email.split('@')[0] ?? '');
}
