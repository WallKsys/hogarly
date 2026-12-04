import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import type { Member } from '@/domain/permissions';
import type { Household } from '@/features/members/api';
import { useExitSplit } from '@/features/members/ExitSplit';
import { es } from '@/i18n/es';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const person = (id: string, name: string, weight: number): Member =>
  ({ id, name, kind: 'person', userId: id, role: 'member', guardianId: null, weight });
const home = (splitVersion: number, ana: number, beto: number, caro: number): Household =>
  ({ name: 'Casa', basis: 'percentage', splitVersion, members: [person('ana', 'Ana', ana), person('beto', 'Beto', beto), person('caro', 'Caro', caro)] });

let last: ReturnType<typeof useExitSplit>;
function Probe({ household, editable, saving = false }: { household: Household; editable: boolean; saving?: boolean }) {
  last = useExitSplit({ household, leaverId: 'caro', editable, saving, title: 'Reparto nuevo' });
  return <>{last.view}<Text>fin</Text></>;
}

test('editable: propone en proporción y entrega el reparto con su versión', async () => {
  await render(<Probe household={home(3, 50, 30, 20)} editable />);
  expect(screen.getByLabelText('Ana %').props.value).toBe('62,5');
  expect(screen.getByLabelText('Beto %').props.value).toBe('37,5');
  expect(screen.queryByLabelText('Caro %')).toBeNull();
  expect(last.split).toEqual({ values: [{ memberId: 'ana', value: 6250 }, { memberId: 'beto', value: 3750 }], version: 3 });
  expect(last.ready).toBe(true);
});

test('editable: lo que no suma no está listo y no manda nada', async () => {
  await render(<Probe household={home(3, 50, 30, 20)} editable />);
  await fireEvent.changeText(screen.getByLabelText('Beto %'), '10');
  expect(last.ready).toBe(false);
  expect(last.split).toBeUndefined();
  expect(screen.getByText(es.split.missing('27,5'))).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Beto %'), '37,5');
  expect(last.ready).toBe(true);
});

test('solo a la vista: muestra cómo queda y no manda nada', async () => {
  await render(<Probe household={home(3, 50, 30, 20)} editable={false} />);
  expect(screen.getByText('Reparto nuevo')).toBeTruthy();
  expect(screen.getByText('Ana: 62,5 %')).toBeTruthy();
  expect(screen.getByText('Beto: 37,5 %')).toBeTruthy();
  expect(screen.queryByLabelText('Ana %')).toBeNull();
  expect(last.split).toBeUndefined();
  expect(last.ready).toBe(true);
});

test('si quien sale no tiene parte, no muestra nada', async () => {
  await render(<Probe household={home(3, 70, 30, 0)} editable />);
  expect(screen.queryByText('Reparto nuevo')).toBeNull();
  expect(last.split).toBeUndefined();
  expect(last.ready).toBe(true);
});

test('si cambia el reparto, vuelve a la propuesta nueva y lo avisa', async () => {
  const view = await render(<Probe household={home(3, 50, 30, 20)} editable />);
  await fireEvent.changeText(screen.getByLabelText('Beto %'), '10');
  await view.rerender(<Probe household={home(4, 40, 40, 20)} editable />);
  expect(screen.getByText(es.errors.stale)).toBeTruthy();
  expect(screen.getByLabelText('Beto %').props.value).toBe('50');
  expect(last.split?.version).toBe(4);
});

test('el cambio que produce la propia salida no se avisa', async () => {
  const view = await render(<Probe household={home(3, 50, 30, 20)} editable />);
  await view.rerender(<Probe household={home(4, 62.5, 37.5, 0)} editable saving />);
  expect(screen.queryByText(es.errors.stale)).toBeNull();
});
