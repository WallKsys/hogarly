// AsyncStorage es un módulo nativo: en las pruebas se usa el de memoria que trae la librería.
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
