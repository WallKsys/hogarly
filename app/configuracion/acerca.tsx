import { useState } from 'react';
import { Linking } from 'react-native';
import { CONTACT_EMAIL, contactUrl } from '@/features/help/contact';
import { es } from '@/i18n/es';
import { versionText } from '@/ui/AppVersion';
import { Brand, Button, Card, Help, Screen } from '@/ui/controls';
import { Paragraph } from '@/ui/Paragraph';

export default function About() {
  const [failed, setFailed] = useState(false);
  const write = () => {
    setFailed(false);
    Linking.openURL(contactUrl(versionText())).catch(() => setFailed(true));
  };
  return (
    <Screen back title={es.about.title}>
      <Card>
        <Brand>{es.appName}</Brand>
        <Paragraph>{es.signIn.tagline}</Paragraph>
        <Help>{versionText()}</Help>
      </Card>
      <Help>{es.about.ideas}</Help>
      <Help>{es.about.credits}</Help>
      <Button label={es.about.write} onPress={write} />
      {failed && <Help selectable>{es.about.noMail(CONTACT_EMAIL)}</Help>}
    </Screen>
  );
}
