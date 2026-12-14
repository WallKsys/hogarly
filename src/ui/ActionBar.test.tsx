import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '@/test/renderScreen';
import { Action, ActionBar } from '@/ui/ActionBar';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

test('cada acción es un icono con su palabra, y para el lector de pantalla el nombre completo', async () => {
  const onPress = jest.fn();
  await renderScreen(() => (
    <ActionBar>
      <Action icon="cash-refund" label="Reintegro" name="Registrar reintegro" onPress={onPress} />
      <Action icon="trash-can-outline" label="Borrar" danger disabled onPress={onPress} />
    </ActionBar>
  ));
  expect(screen.getByText('Reintegro')).toBeTruthy();
  expect(screen.getByTestId('icono-cash-refund')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Registrar reintegro' }));
  expect(onPress).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button', { name: 'Borrar' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});
