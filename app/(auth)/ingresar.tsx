import { useState } from 'react';
import { signInWithGoogle } from '@/features/auth/api';
import { es } from '@/i18n/es';
import { Brand, Button, Card, Centered, ErrorText, Help, Screen } from '@/ui/controls';

export default function SignInScreen() {
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);

  async function enter() {
    setWorking(true);
    setFailed(false);
    try {
      await signInWithGoogle();
    } catch {
      setFailed(true);
    } finally {
      setWorking(false);
    }
  }

  return (
    <Screen>
      <Centered>
        <Card>
          <Brand>{es.appName}</Brand>
          <Help>{es.signIn.tagline}</Help>
          <Button label={es.signIn.button} disabled={working} busy={working} onPress={() => void enter()} />
          <ErrorText>{failed ? es.signIn.retry : null}</ErrorText>
        </Card>
      </Centered>
    </Screen>
  );
}
