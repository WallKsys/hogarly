import { router, type ErrorBoundaryProps } from 'expo-router';
import { Component, useEffect, type ReactElement } from 'react';
import { es } from '@/i18n/es';
import { reportError } from '@/lib/errorReport';
import { LinkButton } from '@/ui/controls';
import { Problem } from '@/ui/Problem';

/** Lo que se ve cuando algo falla al dibujar. */
export function Crashed({ retry, error }: Pick<ErrorBoundaryProps, 'retry'> & { error?: Error }) {
  // Solo la red de la raíz recibe el error; el de una pantalla lo informa `Guard`.
  useEffect(() => {
    if (error) reportError(error, 'raiz');
  }, [error]);

  // Primero se cambia de pantalla: reintentar sobre la que falla volvería a fallar.
  const goHome = () => {
    router.replace('/');
    void retry();
  };
  return (
    <Problem title={es.problem.crashTitle} detail={es.problem.crashDetail} label={es.offline.retry} onPress={() => void retry()}>
      <LinkButton label={es.problem.home} onPress={goHome} />
    </Problem>
  );
}

/** Atrapa la falla de una pantalla sin desarmar la navegación: se puede reintentar ahí o irse. */
class Guard extends Component<{ screen: string; children: ReactElement }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    reportError(error, this.props.screen);
  }
  render() {
    return this.state.failed ? <Crashed retry={async () => this.setState({ failed: false })} /> : this.props.children;
  }
}

/** `screenLayout` de cada navegador. La raíz además usa `Crashed` como `ErrorBoundary`, para lo que no es pantalla. */
export const guardScreen = ({ children, route }: { children: ReactElement; route: { name: string } }) => <Guard screen={route.name}>{children}</Guard>;
