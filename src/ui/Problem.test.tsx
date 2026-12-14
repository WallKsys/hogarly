import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Problem } from '@/ui/Problem';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

test('muestra título, detalle y botón', async () => {
  const onPress = jest.fn();
  await render(<Problem title="Algo salió mal" detail="Probá de nuevo." label="Reintentar" onPress={onPress} />);
  expect(screen.getByRole('header', { name: 'Algo salió mal' })).toBeTruthy();
  expect(screen.getByText('Probá de nuevo.')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Reintentar' })));
  expect(onPress).toHaveBeenCalledTimes(1);
});
