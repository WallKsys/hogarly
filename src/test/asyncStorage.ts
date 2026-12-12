// AsyncStorage es un módulo nativo: en las pruebas se usa el de memoria que trae la librería, vacío en cada prueba.
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

beforeEach(async () => {
  await (require('@react-native-async-storage/async-storage') as { clear: () => Promise<void> }).clear();
});
