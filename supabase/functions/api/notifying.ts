// Las operaciones que pueden dejar un aviso en la cola. `saveRecurring` y `syncRecurring` también:
// un fijo automático se confirma ahí.
const NOTIFYING_OPS = new Set([
  'createPurchase', 'updatePurchase', 'confirmOccurrence', 'saveRecurring', 'syncRecurring',
  'registerPayment', 'confirmPayment', 'rejectPayment',
]);

export const notifies = (op: string): boolean => NOTIFYING_OPS.has(op);

/** Pide que salga la cola. Nunca rechaza: la tarea de cada hora reintenta, pero el fallo tiene que verse. */
export async function sendTrigger(baseUrl: string, secret: string, send: typeof fetch = fetch): Promise<void> {
  try {
    const reply = await send(`${baseUrl}/functions/v1/send-notifications`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ checkStatements: false }),
    });
    if (!reply.ok) console.error('api: no salió el pedido de avisos', reply.status);
  } catch (e) {
    console.error('api: no salió el pedido de avisos', e);
  }
}
