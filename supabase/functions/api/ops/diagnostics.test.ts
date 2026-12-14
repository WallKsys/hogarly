// El registro de errores de la app. El tope y el vencimiento se prueban en la base (330_client_errors).
import { toFailure } from '../errors.ts';
import { ANA, asMember, seedHome } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';

beforeEach(() => seedHome());

const report = { message: 'se rompió', stack: '', screen: 'raiz', appVersion: '1.0.0 apk' };
const call = (input: unknown) => asMember(ANA, (ctx) => runCall(ctx, parseCall({ op: 'reportError', input })));

test('guarda el error y no devuelve nada', async () => {
  await expect(call(report)).resolves.toBeNull();
});

test.each([
  ['un mensaje de más de 500', { ...report, message: 'x'.repeat(501) }],
  ['un mensaje vacío', { ...report, message: '' }],
  ['un dato de más', { ...report, userId: ANA }],
])('%s es bad_input', async (_what, input) => {
  await expect(call(input).catch((e: unknown) => toFailure(e).error)).resolves.toEqual({ key: 'bad_input' });
});
