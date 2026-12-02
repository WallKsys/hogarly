import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { signInWithGoogle } from '@/features/auth/api';
import { es } from '@/i18n/es';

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
    <View style={styles.screen}>
      <Text style={styles.name}>{es.appName}</Text>
      <Text style={styles.tagline}>{es.signIn.tagline}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: working, busy: working }}
        disabled={working}
        onPress={enter}
        style={[styles.button, working && styles.buttonDisabled]}
      >
        <Text style={styles.buttonText}>{es.signIn.button}</Text>
      </Pressable>
      {failed && <Text accessibilityRole="alert" style={styles.error}>{es.signIn.retry}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', padding: 24, gap: 16 },
  name: { fontSize: 32, fontWeight: '700' },
  tagline: { fontSize: 16, color: '#555' },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1f5f4a' },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  error: { color: '#b3261e', fontSize: 14 },
});
