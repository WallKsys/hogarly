import { z } from 'zod';

export const profile = {
  /** Mi perfil en el hogar. Se manda solo lo que cambió. */
  setMyProfile: {
    input: z.strictObject({
      displayName: z.string().trim().min(1).max(40).optional(),
      visibility: z.enum(['open', 'private']).optional(),
      notifications: z.boolean().optional(),
    }),
    output: z.null(),
  },
};
