import { act, screen } from '@testing-library/react-native';

/**
 * El control de arrastrar para actualizar de la pantalla, si lo tiene. El doble de React Native no deja ver
 * sus propiedades en el árbol: se leen de lo que recibe la lista.
 */
export const pullControl = () => screen.getByTestId('desplazable').props.refreshControl as
  { props: { refreshing: boolean; onRefresh: () => void } } | undefined;

export const pull = async () => { await act(async () => { pullControl()!.props.onRefresh(); }); };
