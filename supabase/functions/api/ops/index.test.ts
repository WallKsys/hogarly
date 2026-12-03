import { parseCall } from './index.ts';

// Una app vieja o un cuerpo roto: siempre bad_input, nunca un error inesperado.
test.each([
  ['un cuerpo que no es un objeto', 'hola'],
  ['sin cuerpo', undefined],
  ['sin operación', { input: {} }],
  ['una operación desconocida', { op: 'borrarTodo', input: {} }],
  ['un nombre heredado de Object', { op: 'toString', input: {} }],
  ['sin entrada', { op: 'setMyProfile' }],
  ['un campo de más junto a op e input', { op: 'setMyProfile', input: {}, userId: 'otro' }],
])('%s es bad_input', (_name, body) => {
  expect(() => parseCall(body)).toThrow(expect.objectContaining({ key: 'bad_input' }));
});

test('una llamada válida sale con la entrada ya normalizada', () => {
  expect(parseCall({ op: 'setMyProfile', input: { displayName: ' Anita ' } }))
    .toEqual({ op: 'setMyProfile', input: { displayName: 'Anita' } });
});
