import { fireEvent, render, screen } from '@testing-library/react-native';
import { DateRulePicker } from '@/ui/DateRulePicker';

test('muestra los próximos tres inicios de la regla', async () => {
  await render(<DateRulePicker value={{ kind: 'day_of_month', day: 25 }} today="2026-12-02" onChange={jest.fn()} />);
  expect(screen.getByText(/25 dic 2026.*25 ene 2027.*25 feb 2027/)).toBeTruthy();
});

test('elegir otra semana cambia solo la semana', async () => {
  const onChange = jest.fn();
  await render(<DateRulePicker value={{ kind: 'week_of_month', week: '1', weekday: 4 }} today="2026-12-02" onChange={onChange} />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Última' }));
  expect(onChange).toHaveBeenCalledWith({ kind: 'week_of_month', week: 'last', weekday: 4 });
});
