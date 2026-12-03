import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { useOpenedVersion } from '@/ui/useOpenedVersion';

let save: (version: number) => void = () => {};
function Probe({ version }: { version: number }) {
  const edit = useOpenedVersion(version);
  save = edit.saved;
  return <Text>{edit.changed ? 'cambió' : 'igual'}</Text>;
}

test('el cambio propio no avisa; uno ajeno, sí', async () => {
  const view = await render(<Probe version={1} />);
  expect(screen.getByText('igual')).toBeTruthy();
  await act(() => save(2));
  await view.rerender(<Probe version={2} />);
  expect(screen.getByText('igual')).toBeTruthy();
  await view.rerender(<Probe version={3} />);
  expect(screen.getByText('cambió')).toBeTruthy();
});

test('sin guardar, cualquier versión nueva es ajena', async () => {
  const view = await render(<Probe version={4} />);
  await view.rerender(<Probe version={5} />);
  expect(screen.getByText('cambió')).toBeTruthy();
});
