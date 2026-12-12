// El calendario es nativo: en las pruebas es una vista que conserva sus propiedades, para elegir o cerrar a mano.
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: (props: object) => require('react').createElement(require('react-native').View, { testID: 'calendario', ...props }),
}));
