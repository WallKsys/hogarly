import { notifies } from './notifying.ts';

// Todo lo que puede cargar un gasto común (también un fijo que se confirma solo) o mover un pago
// tiene que disparar el envío; si no, el aviso queda esperando a la tarea de la hora siguiente.
test('después de estas operaciones se mandan los avisos', () => {
  for (const op of ['createPurchase', 'updatePurchase', 'confirmOccurrence', 'saveRecurring', 'syncRecurring',
    'registerPayment', 'confirmPayment', 'rejectPayment']) expect([op, notifies(op)]).toEqual([op, true]);
  expect(notifies('setBudget')).toBe(false);
});
