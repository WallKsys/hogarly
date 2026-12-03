import { z } from 'zod';

const status = z.enum(['pending', 'expired', 'accepted', 'revoked']);

export const invitations = {
  /**
   * Invita a un email de Google, con un rol y, si es alguien que ya está en la lista sin la app,
   * el perfil que reclama. Vence a los 7 días. Solo quien administra.
   */
  createInvitation: {
    input: z.strictObject({
      email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
      role: z.enum(['admin', 'member']),
      memberId: z.guid().nullable(),
    }),
    output: z.strictObject({ invitationId: z.guid() }),
  },
  /** Anula una pendiente. Solo quien administra. */
  revokeInvitation: {
    input: z.strictObject({ id: z.guid() }),
    output: z.null(),
  },
  /**
   * Entra al hogar con una invitación a mi email. Ajena, vencida, anulada o usada: `not_found`.
   * Con hogar, `already_exists`; un reintento de la que ya usé devuelve el mismo hogar.
   */
  acceptInvitation: {
    input: z.strictObject({ invitationId: z.guid() }),
    output: z.strictObject({ householdId: z.guid() }),
  },
  /**
   * Las del hogar, de la más nueva a la más vieja, con el estado según la hora del servidor.
   * `date`: cuándo vence o venció, se aceptó o se anuló, en la zona del hogar. Solo quien administra.
   */
  invitations: {
    input: z.strictObject({}),
    output: z.array(z.strictObject({ id: z.guid(), email: z.string(), status, date: z.iso.date() })),
  },
};
