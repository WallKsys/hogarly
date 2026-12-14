import { installGlobalReporter, reportError, resetReports, setErrorSender } from '@/lib/errorReport';

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.0' } } }));
jest.mock('expo-updates', () => ({ updateId: undefined }));

const send = jest.fn(async (_input: unknown) => null);

beforeEach(() => {
  jest.clearAllMocks();
  resetReports();
  setErrorSender(send);
});

test('manda el mensaje, el detalle, la pantalla y la versión, recortados', () => {
  const error = new Error('m'.repeat(600));
  error.stack = 's'.repeat(5000);
  reportError(error, 'gasto/[id]');
  expect(send).toHaveBeenCalledWith({ message: 'm'.repeat(500), stack: 's'.repeat(4000), screen: 'gasto/[id]', appVersion: '1.0.0 apk' });
});

test.each([['un texto', 'texto'], ['nada', undefined], ['un error sin mensaje', new Error('')]])('si se lanza %s, se informa igual', (_what, thrown) => {
  reportError(thrown, 'raiz');
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/.+/) }));
});

test('lo mismo en la misma pantalla va una vez, y no más de 5 por apertura', () => {
  reportError(new Error('a'), 'raiz');
  reportError(new Error('a'), 'raiz');
  expect(send).toHaveBeenCalledTimes(1);
  for (let n = 0; n < 10; n++) reportError(new Error(`otro ${n}`), 'raiz');
  expect(send).toHaveBeenCalledTimes(5);
});

test.each([
  ['rechaza', async () => { throw new Error('sin señal'); }],
  ['lanza', () => { throw new Error('roto'); }],
])('si el envío %s, no se nota ni se vuelve a informar', async (_how, failing) => {
  const sender = jest.fn(failing as () => Promise<unknown>);
  setErrorSender(sender);
  expect(() => reportError(new Error('a'), 'raiz')).not.toThrow();
  await Promise.resolve();
  expect(sender).toHaveBeenCalledTimes(1);
});

test('sin a quién mandarlo no hace nada', () => {
  resetReports();
  expect(() => reportError(new Error('a'), 'raiz')).not.toThrow();
  expect(send).not.toHaveBeenCalled();
});

test('lo que nadie atrapa se informa y sigue al manejador que había', () => {
  const previous = jest.fn();
  let handler = previous as (error: unknown, fatal?: boolean) => void;
  const utils = { getGlobalHandler: () => handler, setGlobalHandler: (next: typeof handler) => { handler = next; } };
  const before = (globalThis as { ErrorUtils?: unknown }).ErrorUtils;
  (globalThis as { ErrorUtils?: unknown }).ErrorUtils = utils;
  installGlobalReporter();
  const error = new Error('suelto');
  handler(error, true);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ message: 'suelto', screen: 'global' }));
  expect(previous).toHaveBeenCalledWith(error, true);
  (globalThis as { ErrorUtils?: unknown }).ErrorUtils = before;
});
