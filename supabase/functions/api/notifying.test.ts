import { notifies, sendTrigger } from './notifying.ts';

// Todo lo que puede cargar un gasto común (también un fijo que se confirma solo) o mover un pago
// tiene que disparar el envío; si no, el aviso queda esperando a la tarea de la hora siguiente.
test('después de estas operaciones se mandan los avisos', () => {
  for (const op of ['createPurchase', 'updatePurchase', 'confirmOccurrence', 'saveRecurring', 'syncRecurring',
    'registerPayment', 'confirmPayment', 'rejectPayment']) expect([op, notifies(op)]).toEqual([op, true]);
  expect(notifies('setBudget')).toBe(false);
});

afterEach(() => jest.restoreAllMocks());

test('pide el envío con el secreto', async () => {
  const send = jest.fn(async () => new Response('{}'));
  await sendTrigger('https://x.test', 's', send);
  expect(send).toHaveBeenCalledWith('https://x.test/functions/v1/send-notifications',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ checkStatements: false }),
      headers: { Authorization: 'Bearer s', 'Content-Type': 'application/json' } }));
});

test.each([
  ['una respuesta 401', async () => new Response('', { status: 401 })],
  ['un corte', async (): Promise<Response> => { throw new Error('red'); }],
])('%s queda en el registro y no rompe', async (_what, send) => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  await expect(sendTrigger('https://x.test', 's', send)).resolves.toBeUndefined();
  expect(log).toHaveBeenCalledTimes(1);
});
