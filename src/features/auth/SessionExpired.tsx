import { useState } from 'react';
import { signInWithGoogle } from '@/features/auth/api';
import { es } from '@/i18n/es';
import { ErrorText } from '@/ui/controls';
import { Problem } from '@/ui/Problem';

/** La sesión dejó de servir sin que nadie la cerrara. La cola sin enviar queda guardada. */
export function SessionExpired() {
  const [failed, setFailed] = useState(false);
  async function enter() {
    setFailed(false);
    try {
      await signInWithGoogle();
    } catch {
      setFailed(true);
    }
  }
  return (
    <Problem title={es.problem.expiredTitle} detail={es.problem.expiredDetail} label={es.problem.signInAgain} onPress={() => void enter()}>
      <ErrorText>{failed ? es.signIn.retry : undefined}</ErrorText>
    </Problem>
  );
}
