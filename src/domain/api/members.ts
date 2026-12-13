import { z } from 'zod';

const name = z.string().trim().min(1).max(40);

/**
 * Cómo queda el reparto cuando alguien sale: las personas que quedan, cada una una vez, con las
 * unidades de setHouseholdSplit. `version`: la que se vio.
 */
const exitSplit = z.strictObject({
  values: z.array(z.strictObject({ memberId: z.guid(), value: z.int().min(0).max(10_000) })),
  version: z.int().min(1),
});

export const members = {
  /** Alguien sin la app, a cargo de una persona registrada. Entra con la parte de quien se suma. */
  addUnconnectedMember: {
    input: z.strictObject({ name, guardianId: z.guid() }),
    output: z.strictObject({ memberId: z.guid() }),
  },
  /** Nombre, rol o responsable de un miembro activo. Se manda solo lo que cambió. */
  updateMember: {
    input: z.strictObject({
      id: z.guid(),
      name: name.optional(),
      role: z.enum(['admin', 'member']).optional(),
      /** Solo de alguien sin la app o del fondo. */
      guardianId: z.guid().optional(),
    }),
    output: z.null(),
  },
  /**
   * El reparto completo, con cada persona activa una vez. `value`: 1 o 0 en partes iguales;
   * centésimas en porcentajes. `version`: la que se abrió; si alguien lo cambió antes, `stale`.
   */
  setHouseholdSplit: {
    input: z.strictObject({
      basis: z.enum(['equal', 'percentage']),
      values: z.array(z.strictObject({ memberId: z.guid(), value: z.int().min(0).max(10_000) })),
      version: z.int().min(1),
    }),
    /** La versión que quedó. */
    output: z.strictObject({ version: z.int().min(1) }),
  },
  /**
   * Saca a alguien del hogar: uno mismo o, si administra, a otro. `guardianId` (un administrador)
   * responde por sus pagos; `archive` confirma que se archivan sus medios y tarjetas.
   */
  deactivateMember: {
    /** Sin `split`, la parte pasa en proporción. Solo lo manda un administrador. */
    input: z.strictObject({ id: z.guid(), guardianId: z.guid(), archive: z.boolean(), split: exitSplit.optional(), allowBalance: z.boolean().optional() }),
    output: z.null(),
  },
  /**
   * Salir del propio hogar. El único registrado lo borra entero y confirma escribiendo su nombre
   * (`confirmName`). Un único administrador nombra antes a otros registrados (`successors`);
   * responde por sus pagos el primer administrador que queda. `archive`: como en deactivateMember.
   */
  leaveHousehold: {
    input: z.strictObject({
      confirmName: z.string().trim().max(60).optional(),
      successors: z.array(z.guid()).max(50),
      archive: z.boolean(),
      split: exitSplit.optional(),
      allowBalance: z.boolean().optional(),
    }),
    output: z.null(),
  },
  /** El fondo común. Si estuvo y se apagó, vuelve el mismo. */
  enableFund: {
    input: z.strictObject({ name, guardianId: z.guid() }),
    output: z.strictObject({ memberId: z.guid() }),
  },
};
