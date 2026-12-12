import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { es } from '@/i18n/es';
import { Icon } from '@/ui/Icon';
import { makeStyles, useTheme } from '@/ui/theme';

type ScreenProps = {
  title?: string;
  /** Flecha para volver: las pantallas interiores. */
  back?: boolean;
  /** El bloque de color (`Hero`): va a todo el ancho y el contenido lo monta. */
  hero?: ReactNode;
  children?: ReactNode;
};

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function Screen({ title, back = false, hero, children }: ScreenProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.safe, hero ? styles.safeHero : null]} {...(hero ? { edges: ['top', 'left', 'right'] as const } : {})}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView style={styles.scroll} contentContainerStyle={hero ? styles.withHero : styles.screen} keyboardShouldPersistTaps="handled">
          {hero}
          {hero ? <View style={styles.sheet}>{children}</View> : (
            <>
              {(back || title !== undefined) && (
                <View style={styles.header}>
                  {back && (
                    <Pressable accessibilityRole="button" accessibilityLabel={es.nav.back} onPress={goBack} style={styles.back}>
                      <Icon name="arrow-left" size={24} color={colors.text} />
                    </Pressable>
                  )}
                  {title !== undefined && <Text accessibilityRole="header" style={styles.title}>{title}</Text>}
                </View>
              )}
              {children}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Spinner() {
  const { colors } = useTheme();
  return <ActivityIndicator color={colors.accent} size="large" />;
}

/** El contenido al medio de la pantalla. */
export function Centered({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.centered}>{children}</View>;
}

/** Un bloque blanco que agrupa. */
export function Card({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.card}>{children}</View>;
}

/** El nombre de la app, grande, donde todavía no hay hogar. */
export function Brand({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text accessibilityRole="header" style={styles.brand}>{children}</Text>;
}

export function Help({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.help}>{children}</Text>;
}

export function Label({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.label}>{children}</Text>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return children ? <Text accessibilityRole="alert" style={styles.error}>{children}</Text> : null;
}

export function Button({ label, onPress, disabled = false, busy }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, ...(busy !== undefined && { busy }) }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, disabled && styles.disabled]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export function LinkButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  const styles = useStyles();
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
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.row}>
      <View style={styles.fill}>
        <Text style={styles.rowLabel}>{label}</Text>
        {detail && <Text style={styles.help}>{detail}</Text>}
      </View>
      <Icon name="chevron-right" color={colors.muted} />
    </Pressable>
  );
}

/** Se marca o desmarca ahí mismo. */
export function CheckRow({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={onToggle}
      style={styles.row}
    >
      <Text style={[styles.rowLabel, styles.fill]}>{label}</Text>
      <Icon name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={checked ? colors.accent : colors.muted} />
    </Pressable>
  );
}

/** Una fila que solo informa. */
export function InfoRow({ label, detail }: { label: string; detail?: string }) {
  const styles = useStyles();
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
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <TextInput accessibilityLabel={label} style={styles.input} placeholderTextColor={colors.muted} {...input} />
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
  const styles = useStyles();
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

const useStyles = makeStyles((c) => ({
  safe: { flex: 1, backgroundColor: c.bg },
  safeHero: { backgroundColor: c.hero },
  fill: { flex: 1 },
  scroll: { flex: 1, backgroundColor: c.bg },
  screen: { padding: 16, gap: 14, flexGrow: 1 },
  withHero: { flexGrow: 1 },
  sheet: { flexGrow: 1, marginTop: -22, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: c.bg, padding: 16, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  back: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center', marginLeft: -12 },
  title: { flex: 1, fontSize: 22, fontWeight: '700', color: c.text },
  card: { backgroundColor: c.card, borderRadius: 18, padding: 14, gap: 10, elevation: 1, shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } },
  brand: { fontSize: 32, fontWeight: '700', color: c.accent },
  centered: { flex: 1, justifyContent: 'center', gap: 16 },
  help: { fontSize: 14, color: c.muted },
  label: { fontSize: 14, fontWeight: '700', color: c.text },
  error: { fontSize: 14, color: c.error },
  field: { gap: 6 },
  input: { minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 14, paddingHorizontal: 14, fontSize: 16, color: c.text, backgroundColor: c.card },
  button: { minHeight: 48, paddingHorizontal: 14, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accent },
  disabled: { opacity: 0.5 },
  buttonText: { color: c.onAccent, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  link: { minHeight: 48, justifyContent: 'center' },
  linkText: { color: c.accent, fontSize: 16, fontWeight: '700' },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.card, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, elevation: 1, shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } },
  rowLabel: { fontSize: 16, color: c.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 48, minWidth: 48, paddingHorizontal: 14, borderRadius: 24, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  chipSelected: { backgroundColor: c.accent, borderColor: c.accent },
  chipText: { fontSize: 15, color: c.text },
  chipTextSelected: { color: c.onAccent },
}));
