// Claves de error de la función `api`. La app muestra el texto de cada una (es.errors) y nunca
// mira un código de PostgreSQL.
export const ERROR_KEYS = ['unauthenticated', 'no_household', 'no_permission', 'not_found', 'bad_input',
  'already_exists', 'stale', 'rule', 'unexpected'] as const;
export type ErrorKey = (typeof ERROR_KEYS)[number];

/** Por qué se rompe una regla (`rule`). Lista cerrada: cada área suma las suyas. */
export type RuleReason = 'integrity' | 'date_too_far'
  // Miembros y reparto
  | 'split_total' | 'members_mismatch' | 'last_admin' | 'has_wards' | 'has_resources' | 'guardian_invalid'
  // Invitaciones y salida
  | 'name_mismatch' | 'successor_invalid' | 'needs_admin' | 'not_claimable' | 'has_balance' | 'has_pending_payments'
  // Medios y resúmenes
  | 'archived' | 'crossed_statement' | 'needs_payer' | 'first_closing_missing'
  // Compras
  | 'future_date' | 'installments_not_allowed' | 'split_invalid' | 'payer_invalid' | 'method_mismatch' | 'amount_too_small' | 'refund_invalid'
  // Monedas
  | 'currency_has_refunds' | 'currency_whole_purchase' | 'date_whole_purchase'
  // Fijos
  | 'occurrence_done'
  // Pagos
  | 'payment_state' | 'settlement_off';

export class DomainError extends Error {
  constructor(readonly key: ErrorKey, readonly data?: { reason?: RuleReason } & Record<string, unknown>) {
    super(key);
    this.name = 'DomainError';
  }
}
