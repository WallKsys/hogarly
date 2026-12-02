import type { ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { es } from '@/i18n/es';
import { SafeAreaView } from 'react-native-safe-area-context';

const COLORS = { ink: '#111', soft: '#555', line: '#c9c9c9', brand: '#1f5f4a', error: '#b3261e' };

export function Screen({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
          {title && <Text accessibilityRole="header" style={styles.title}>{title}</Text>}
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Spinner() {
  return <ActivityIndicator color={COLORS.brand} size="large" />;
}

export function Help({ children }: { children: ReactNode }) {
  return <Text style={styles.help}>{children}</Text>;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  return children ? <Text accessibilityRole="alert" style={styles.error}>{children}</Text> : null;
}

export function Button({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, disabled && styles.disabled]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export function LinkButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.link, disabled && styles.disabled]}
    >
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

/** Una fila con flecha abre algo. */
export function Row({ label, detail, onPress }: { label: string; detail?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.row}>
      <View style={styles.fill}>
        <Text style={styles.rowLabel}>{label}</Text>
        {detail && <Text style={styles.help}>{detail}</Text>}
      </View>
      <Text style={styles.help}>›</Text>
    </Pressable>
  );
}

/** Se marca o desmarca ahí mismo. */
export function CheckRow({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={onToggle}
      style={styles.row}
    >
      <Text style={[styles.rowLabel, styles.fill]}>{label}</Text>
      <Text style={styles.rowLabel}>{checked ? '✓' : '–'}</Text>
    </Pressable>
  );
}

/** Una fila que solo informa. */
export function InfoRow({ label, detail }: { label: string; detail?: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.fill}>
        <Text style={styles.rowLabel}>{label}</Text>
        {detail && <Text style={styles.help}>{detail}</Text>}
      </View>
    </View>
  );
}

type FieldProps = { label: string; error?: string } & Pick<
  TextInputProps, 'value' | 'onChangeText' | 'maxLength' | 'autoCapitalize' | 'keyboardType'
>;

export function Field({ label, error, ...input }: FieldProps) {
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <TextInput accessibilityLabel={label} style={styles.input} {...input} />
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

export const YES_NO = [
  { value: 'on', label: es.settings.on },
  { value: 'off', label: es.settings.off },
] as const;

/** Pastillas: se elige una ahí mismo. */
export function Chips<T extends string | number>({ label, options, value, onChange }: {
  label: string;
  options: readonly { value: T; label: string }[];
  /** `null`: todavía no se eligió. */
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <View accessibilityRole="radiogroup" style={styles.chips}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(option.value)}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  fill: { flex: 1 },
  screen: { padding: 24, gap: 20, flexGrow: 1 },
  title: { fontSize: 26, fontWeight: '700', color: COLORS.ink },
  help: { fontSize: 14, color: COLORS.soft },
  label: { fontSize: 14, fontWeight: '600', color: COLORS.ink },
  error: { fontSize: 14, color: COLORS.error },
  field: { gap: 6 },
  input: { minHeight: 48, borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: COLORS.ink },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.brand },
  disabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  link: { minHeight: 48, justifyContent: 'center' },
  linkText: { color: COLORS.brand, fontSize: 16, fontWeight: '600' },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowLabel: { fontSize: 16, color: COLORS.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 48, minWidth: 48, paddingHorizontal: 14, borderRadius: 24, borderWidth: 1, borderColor: COLORS.line, alignItems: 'center', justifyContent: 'center' },
  chipSelected: { backgroundColor: COLORS.brand, borderColor: COLORS.brand },
  chipText: { fontSize: 15, color: COLORS.ink },
  chipTextSelected: { color: '#fff' },
});
