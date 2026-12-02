export type MethodKind = 'cash' | 'debit' | 'credit';

/** No se guarda: sale de si tiene pagador fijo y cierre. */
export function methodKind(method: { payerId: string | null; closing: object | null }): MethodKind {
  if (method.payerId === null) return 'cash';
  return method.closing ? 'credit' : 'debit';
}
