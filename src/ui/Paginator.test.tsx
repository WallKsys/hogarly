import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { es } from '@/i18n/es';
import { applyOrder, Paginator, SortToggle, usePagination, type SortOrder } from '@/ui/Paginator';

function Demo({ items, pageSize = 2, resetKey }: { items: string[]; pageSize?: number; resetKey?: string }) {
  const p = usePagination(items, pageSize, resetKey);
  return (
    <>
      {p.visible.map((item) => <Text key={item}>{item}</Text>)}
      <Paginator
        page={p.page}
        totalPages={p.totalPages}
        totalItems={p.totalItems}
        showAll={p.showAll}
        onPage={p.setPage}
        onToggleShowAll={p.toggleShowAll}
      />
    </>
  );
}

test('con una sola página no muestra controles', async () => {
  await render(<Demo items={['a', 'b']} pageSize={2} />);
  expect(screen.getByText('a')).toBeTruthy();
  expect(screen.getByText('b')).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.pagination.next })).toBeNull();
});

test('navega entre páginas, alterna Ver todos y reinicia al cambiar resetKey', async () => {
  const items = ['i1', 'i2', 'i3', 'i4', 'i5'];
  const { rerender } = await render(<Demo items={items} pageSize={2} resetKey="p1" />);

  expect(screen.getByText('i1')).toBeTruthy();
  expect(screen.getByText('i2')).toBeTruthy();
  expect(screen.queryByText('i3')).toBeNull();
  expect(screen.getByText(es.pagination.page(1, 3))).toBeTruthy();
  expect(screen.getByRole('button', { name: es.pagination.previous })).toBeDisabled();

  await fireEvent.press(screen.getByRole('button', { name: es.pagination.next }));
  expect(screen.getByText('i3')).toBeTruthy();
  expect(screen.getByText('i4')).toBeTruthy();
  expect(screen.queryByText('i1')).toBeNull();
  expect(screen.getByText(es.pagination.page(2, 3))).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: es.pagination.showAll(5) }));
  for (const item of items) expect(screen.getByText(item)).toBeTruthy();
  expect(screen.queryByText(es.pagination.page(2, 3))).toBeNull();

  // Cambiar de período reinicia a página 1 y sale de "Ver todos".
  await rerender(<Demo items={items} pageSize={2} resetKey="p2" />);
  expect(screen.getByText('i1')).toBeTruthy();
  expect(screen.queryByText('i3')).toBeNull();
  expect(screen.getByText(es.pagination.page(1, 3))).toBeTruthy();
});

test('applyOrder y SortToggle alternan entre más nuevos y más viejos primero', async () => {
  expect(applyOrder(['nuevo', 'viejo'], 'desc')).toEqual(['nuevo', 'viejo']);
  expect(applyOrder(['nuevo', 'viejo'], 'asc')).toEqual(['viejo', 'nuevo']);

  const onChange = jest.fn();
  const { rerender } = await render(<SortToggle order="desc" onChange={onChange} />);
  await fireEvent.press(screen.getByRole('button', { name: es.pagination.newestFirst }));
  expect(onChange).toHaveBeenCalledWith('asc');

  await rerender(<SortToggle order="asc" onChange={onChange} />);
  await fireEvent.press(screen.getByRole('button', { name: es.pagination.oldestFirst }));
  expect(onChange).toHaveBeenCalledWith('desc');
});
