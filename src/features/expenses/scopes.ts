export type EditScope = 'this' | 'following' | 'all';

/**
 * A qué cuotas llega un cambio o un borrado: una compra de una cuota solo tiene "toda la compra"; si
 * no, esta, las siguientes (incluye la actual, así que no en la última) o todas.
 */
export function scopeChoices(installmentNumber: number, installmentCount: number): EditScope[] {
  if (installmentCount === 1) return ['all'];
  return installmentNumber === installmentCount ? ['this', 'all'] : ['this', 'following', 'all'];
}
