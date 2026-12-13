// Las operaciones que pueden dejar un aviso en la cola. `saveRecurring` y `syncRecurring` también:
// un fijo automático se confirma ahí.
const NOTIFYING_OPS = new Set([
  'createPurchase', 'updatePurchase', 'confirmOccurrence', 'saveRecurring', 'syncRecurring',
  'registerPayment', 'confirmPayment', 'rejectPayment',
]);

export const notifies = (op: string): boolean => NOTIFYING_OPS.has(op);
