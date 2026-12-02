import { useState } from 'react';
import { signOut } from '@/features/auth/api';
import { es } from '@/i18n/es';
import { ErrorText, LinkButton } from '@/ui/controls';

export function SignOutButton() {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <LinkButton label={es.home.signOut} onPress={() => void signOut().catch(() => setFailed(true))} />
      <ErrorText>{failed ? es.home.signOutFailed : undefined}</ErrorText>
    </>
  );
}
