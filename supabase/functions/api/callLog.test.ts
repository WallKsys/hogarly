import { callLine } from './callLog.ts';

test('una línea por llamada: operación, cuánto tardó y cómo terminó', () => {
  expect(JSON.parse(callLine('createPurchase', 12.6, 'ok'))).toEqual({ op: 'createPurchase', ms: 13, result: 'ok' });
  expect(JSON.parse(callLine('desconocida', 0, 'bad_input'))).toEqual({ op: 'desconocida', ms: 0, result: 'bad_input' });
});
