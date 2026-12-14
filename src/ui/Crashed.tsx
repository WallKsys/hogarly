import { router, type ErrorBoundaryProps } from 'expo-router';
import { Component, type ReactElement } from 'react';
import { es } from '@/i18n/es';
import { LinkButton } from '@/ui/controls';
import { Problem } from '@/ui/Problem';

/** Lo que se ve cuando algo falla al dibujar. */
export function Crashed({ retry }: Pick<ErrorBoundaryProps, 'retry'>) {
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
class Guard extends Component<{ children: ReactElement }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Crashed retry={async () => this.setState({ failed: false })} /> : this.props.children;
  }
}

/** `screenLayout` de cada navegador. La raíz además usa `Crashed` como `ErrorBoundary`, para lo que no es pantalla. */
export const guardScreen = ({ children }: { children: ReactElement }) => <Guard>{children}</Guard>;
