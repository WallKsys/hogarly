import { router } from 'expo-router';
import { Children, createContext, use, type ReactElement, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, Text, TextInput, useWindowDimensions, View, type TextInputProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { es } from '@/i18n/es';
import type { Tone } from '@/ui/Hero';
import { Icon } from '@/ui/Icon';
import type { IconGroup } from '@/ui/categoryIconSet';
import { makeStyles, useTheme } from '@/ui/theme';

/** Dónde está una fila: adentro de un `Group` o de una `Card` no dibuja su propia tarjeta. */
const Container = createContext<'group' | 'card' | null>(null);

type ScreenProps = {
  title?: string;
  /** A la derecha del encabezado: la `InfoButton` que vale para toda la pantalla. */
  action?: ReactNode;
  /** Flecha para volver: las pantallas interiores. */
  back?: boolean;
  /** Una pestaña: la barra de abajo ya deja el margen de los botones del celular. */
  tab?: boolean;
  /** El bloque de color (`Hero`): va a todo el ancho y el contenido lo monta. */
  hero?: ReactNode;
  /** El del bloque: pinta también lo de arriba. */
  tone?: Tone;
  /** Lo que queda fijo abajo, a la vista con el teclado abierto. */
  footer?: ReactNode;
  /** Arrastrar hacia abajo vuelve a leer (`useRefresh`). Los formularios no: releer mientras se escribe confunde. */
  refresh?: { refreshing: boolean; onRefresh: () => void };
  children?: ReactNode;
};

/** Para lo que dentro de una tarjeta necesita verse como un campo. */
export const useInCard = () => use(Container) === 'card';

/** Para lo que dentro de un `Group` es un renglón más. */
export const useInGroup = () => use(Container) === 'group';

/** Lo que se dibuja aparte (una hoja) no está en la tarjeta de quien lo abrió. */
export function OutsideCards({ children }: { children: ReactNode }) {
  return <Container value={null}>{children}</Container>;
}

/** Con la letra grande las filas pasan a dos renglones; con la normal, el importe se queda al lado. */
const useLargeFont = () => useWindowDimensions().fontScale > 1.3;

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function Screen({ title, action, back = false, tab = false, hero, tone = 'ok', footer, refresh, children }: ScreenProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // Con bloque de color el margen de abajo va aparte, para que no salga del color del bloque.
  return (
    <SafeAreaView testID="pantalla" style={[styles.safe, hero ? styles.safeHero : null, hero && tone === 'warn' ? styles.safeWarn : null, hero && tone === 'over' ? styles.safeOver : null]} {...(hero || tab ? { edges: ['top', 'left', 'right'] as const } : {})}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView
          testID="desplazable" style={styles.scroll} contentContainerStyle={hero ? styles.withHero : styles.screen} keyboardShouldPersistTaps="handled"
          {...(refresh && { refreshControl: (
            <RefreshControl
              refreshing={refresh.refreshing} onRefresh={refresh.onRefresh}
              colors={[colors.accent]} tintColor={colors.accent} progressBackgroundColor={colors.card}
            />
          ) })}
        >
          {hero}
          {hero ? <View style={styles.sheet}>{children}</View> : (
            <>
              {(back || title !== undefined || action !== undefined) && (
                <View style={styles.header}>
                  {back && (
                    <Pressable accessibilityRole="button" accessibilityLabel={es.nav.back} onPress={goBack} style={styles.back}>
                      <Icon name="arrow-left" size={24} color={colors.text} />
                    </Pressable>
                  )}
                  {title !== undefined ? <Text accessibilityRole="header" style={styles.title}>{title}</Text> : <View style={styles.fill} />}
                  {action}
                </View>
              )}
              {children}
            </>
          )}
        </ScrollView>
        {footer && <View style={styles.footer}>{footer}</View>}
      </KeyboardAvoidingView>
      {hero && !tab && <View testID="margen-abajo" style={[styles.underHero, { height: insets.bottom }]} />}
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

/** Un bloque que agrupa; adentro de un `Group` es un renglón más. */
export function Card({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const grouped = use(Container) === 'group';
  return (
    <View style={grouped ? styles.groupedCard : styles.card}>
      <Container value="card">{children}</Container>
    </View>
  );
}

/** El nombre de la app, grande, donde todavía no hay hogar. */
export function Brand({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text accessibilityRole="header" style={styles.brand}>{children}</Text>;
}

export function Help({ children, selectable }: { children: ReactNode; selectable?: boolean }) {
  const styles = useStyles();
  return <Text selectable={selectable} style={styles.help}>{children}</Text>;
}

/** Un rótulo; `info` (una `InfoButton`) va en su misma línea. */
export function Label({ children, info, header = false }: { children: ReactNode; info?: ReactNode; header?: boolean }) {
  const styles = useStyles();
  const text = <Text {...(header && { accessibilityRole: 'header' as const })} style={[styles.label, info !== undefined && styles.shrink]}>{children}</Text>;
  return info === undefined ? text : <View testID="rotulo" style={styles.labelRow}>{text}{info}</View>;
}

/** El título de una sección. */
export function SectionTitle({ children, info }: { children: ReactNode; info?: ReactNode }) {
  return <Label header info={info}>{children}</Label>;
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


/** Una tarjeta que agrupa filas, separadas por una línea. */
export function Group({ title, info, children }: { title?: string; info?: ReactNode; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.field}>
      {title !== undefined && <SectionTitle info={info}>{title}</SectionTitle>}
      <View style={styles.group}>
        <Container value="group">
          {/* La clave del hijo, no su lugar: sumar una fila arriba no le borra lo escrito a las de abajo. */}
          {Children.toArray(children).map((child, index) => (
            <View key={(child as ReactElement).key ?? index} style={index > 0 && styles.divider}>{child}</View>
          ))}
        </Container>
      </View>
    </View>
  );
}

/** Lo que va adelante de una fila: un ícono o una inicial. */
export function Circle({ children, tint }: { children: ReactNode; tint?: IconGroup }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return <View testID="circulo" style={[styles.circle, tint && { backgroundColor: colors.tints[tint] }]}>{children}</View>;
}

export function Initial({ name }: { name: string }) {
  const styles = useStyles();
  return <Circle><Text maxFontSizeMultiplier={1.3} style={styles.initial}>{name.trim().charAt(0).toUpperCase()}</Text></Circle>;
}

function useRowStyle() {
  const styles = useStyles();
  const container = use(Container);
  const large = useLargeFont();
  const base = container === 'group' ? styles.groupedRow : container === 'card' ? styles.cardRow : styles.row;
  return [base, !large && styles.oneLine];
}

type RowContent = { label: string; detail?: string; leading?: ReactNode; /** El importe, a la derecha. */ amount?: string; /** Una línea chica bajo el importe (quién pagó). */ note?: string; /** A favor. */ positive?: boolean };

function RowBody({ label, detail, leading, amount, note, positive, trailing }: RowContent & { trailing?: ReactNode }) {
  const styles = useStyles();
  const large = useLargeFont();
  return (
    <>
      {leading}
      <View style={large ? styles.rowTextLarge : styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        {detail && <Text style={styles.help}>{detail}</Text>}
      </View>
      {amount !== undefined && (note === undefined
        ? <Text style={[styles.rowAmount, positive && styles.positive]}>{amount}</Text>
        : (
          <View style={styles.amountWithNote}>
            <Text style={[styles.rowAmount, positive && styles.positive]}>{amount}</Text>
            <Text numberOfLines={1} style={styles.note}>{note}</Text>
          </View>
        ))}
      {trailing}
    </>
  );
}

/** Una fila con flecha abre algo. `action` dice con palabras qué hace, en lugar de la flecha; `name`, cómo se la nombra. */
export function Row({ action, name, onPress, ...content }: RowContent & { action?: string; name?: string; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const bare = useRowStyle();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name ?? content.label} onPress={onPress} style={bare}>
      <RowBody
        {...content}
        // Importe o flecha: los dos juntos le quitan lugar al nombre.
        trailing={action ? <Text style={styles.linkText}>{action}</Text> : content.amount === undefined && <Icon name="chevron-right" color={colors.muted} />}
      />
    </Pressable>
  );
}

/** Se marca o desmarca ahí mismo. */
export function CheckRow({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const rowStyle = useRowStyle();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={onToggle}
      style={rowStyle}
    >
      <Text style={[styles.rowLabel, styles.fill]}>{label}</Text>
      <Icon name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={checked ? colors.accent : colors.muted} />
    </Pressable>
  );
}

/** Una fila que solo informa. */
export function InfoRow(content: RowContent) {
  const styles = useStyles();
  const bare = useRowStyle();
  return (
    <View style={bare}>
      <RowBody {...content} />
    </View>
  );
}

/** Para los vacíos y las esperas. */
export function Empty({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={[styles.card, typeof children === 'string' && styles.empty]}>
      {typeof children === 'string' ? <Text style={[styles.help, styles.center]}>{children}</Text> : children}
    </View>
  );
}

type FieldProps = { label: string; error?: string; info?: ReactNode } & Pick<
  TextInputProps, 'value' | 'onChangeText' | 'maxLength' | 'autoCapitalize' | 'keyboardType' | 'autoFocus'
>;

export function Field({ label, error, info, ...input }: FieldProps) {
  const styles = useStyles();
  const { colors, dark } = useTheme();
  return (
    <View style={styles.field}>
      <Label info={info}>{label}</Label>
      <TextInput
        accessibilityLabel={label}
        keyboardAppearance={dark ? 'dark' : 'light'}
        style={styles.input}
        placeholderTextColor={colors.muted}
        {...input}
      />
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

export const YES_NO = [
  { value: 'on', label: es.settings.on },
  { value: 'off', label: es.settings.off },
] as const;

/** Pastillas: se elige una ahí mismo. */
export function Chips<T extends string | number>({ label, options, value, onChange, info }: {
  label: string;
  info?: ReactNode;
  options: readonly { value: T; label: string }[];
  /** `null`: todavía no se eligió. */
  value: T | null;
  onChange: (value: T) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.field}>
      <Label info={info}>{label}</Label>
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

type Option<T> = { value: T; label: string };

/** Dos opciones excluyentes, partidas a lo ancho. */
export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const styles = useStyles();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.segmented}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && styles.chipSelected]}
          >
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Opciones una debajo de otra, para las hojas. */
export function ChoiceList<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choices}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(option.value)}
            style={styles.row}
          >
            <Text style={[styles.rowLabel, styles.fill]}>{option.label}</Text>
            <Icon name={selected ? 'radiobox-marked' : 'radiobox-blank'} color={selected ? colors.accent : colors.muted} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** Un importe destacado, para leer. */
export function BigFigure({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.card}>
      <Text style={styles.help}>{label}</Text>
      <Text maxFontSizeMultiplier={1.3} style={styles.figure}>{value}</Text>
    </View>
  );
}

/** Lo que ocupa la moneda al lado del monto sin caja; del otro lado va un hueco igual, y el número queda al centro. */
const SIDE = 80;

/**
 * El tamaño del número sin caja: se achica para que se lea entero, y si ni así entra al centro usa también
 * el hueco.
 */
function bigAmountSize(screenWidth: number, chars: number) {
  const room = screenWidth - 32 - 8 - (SIDE + 8); // márgenes de la pantalla y del renglón, y la moneda
  const fit = (width: number) => Math.min(48, Math.floor(width / (Math.max(chars, 1) * 0.6))); // una cifra en negrita mide ~0,6
  const between = fit(room - (SIDE + 8));
  return between >= 28 ? { centered: true, fontSize: between } : { centered: false, fontSize: Math.min(28, fit(room)) };
}

/** El monto, grande, con la moneda al lado. */
export function AmountField({ label, value, onChangeText, currency, onPressCurrency, error, big = false }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  currency: string;
  /** Con ella la moneda se puede elegir: el código es un botón. */
  onPressCurrency?: () => void;
  error?: string;
  /** Cargar un gasto: al centro, sin caja ni rótulo a la vista. */
  big?: boolean;
}) {
  const styles = useStyles();
  const { colors, dark } = useTheme();
  const { width } = useWindowDimensions();
  const size = bigAmountSize(width, value.length);
  const unit = onPressCurrency ? (
    <Pressable accessibilityRole="button" accessibilityLabel={`${es.currency.label}: ${currency}`} onPress={onPressCurrency} style={[styles.currencyButton, big && styles.currencyPill]}>
      <Text maxFontSizeMultiplier={1.3} style={styles.currency}>{currency}</Text>
      <Icon name="chevron-down" size={20} color={colors.muted} />
    </Pressable>
  ) : <Text maxFontSizeMultiplier={1.3} style={styles.currency}>{currency}</Text>;
  return (
    <View style={styles.field}>
      {!big && <Label>{label}</Label>}
      <View testID={big ? 'monto-grande' : undefined} style={big ? styles.bigAmount : styles.amountBox}>
        {big ? <View testID="monto-moneda" style={styles.side}>{unit}</View> : unit}
        <TextInput
          accessibilityLabel={label}
          keyboardAppearance={dark ? 'dark' : 'light'}
          keyboardType="decimal-pad"
          onChangeText={onChangeText}
          placeholder="0"
          placeholderTextColor={colors.muted}
          maxFontSizeMultiplier={1}
          style={[styles.amount, big && styles.amountCentered, big && { fontSize: size.fontSize }]}
          value={value}
        />
        {big && size.centered && <View testID="monto-hueco" style={styles.side} />}
      </View>
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  footer: { gap: 8, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line },
  segmented: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 18, backgroundColor: c.card },
  segment: { flex: 1, minHeight: 48, paddingHorizontal: 10, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  choices: { gap: 8 },
  figure: { fontSize: 40, fontWeight: '700', fontVariant: ['tabular-nums'], color: c.text },
  amountBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 14 },
  currency: { fontSize: 18, fontWeight: '700', color: c.muted },
  currencyButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 2 },
  bigAmount: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  side: { width: SIDE, alignItems: 'flex-start' },
  currencyPill: { backgroundColor: c.soft, borderRadius: 14, paddingHorizontal: 12 },
  amountCentered: { textAlign: 'center', color: c.accent, fontWeight: '700' },
  amount: { flex: 1, minHeight: 72, fontSize: 48, fontVariant: ['tabular-nums'], textAlign: 'right', color: c.text },
  safe: { flex: 1, backgroundColor: c.bg },
  safeHero: { backgroundColor: c.hero },
  safeWarn: { backgroundColor: c.heroWarn },
  safeOver: { backgroundColor: c.heroOver },
  underHero: { backgroundColor: c.bg },
  fill: { flex: 1 },
  scroll: { flex: 1, backgroundColor: c.bg },
  screen: { padding: 16, gap: 14, flexGrow: 1 },
  withHero: { flexGrow: 1 },
  sheet: { flexGrow: 1, marginTop: -22, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: c.bg, padding: 16, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  back: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center', marginLeft: -12 },
  title: { flex: 1, fontSize: 22, fontWeight: '700', color: c.text },
  card: { backgroundColor: c.card, borderRadius: 20, padding: 14, gap: 10, elevation: 1, shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } },
  brand: { fontSize: 32, fontWeight: '700', color: c.accent },
  centered: { flex: 1, justifyContent: 'center', gap: 16 },
  help: { fontSize: 14, color: c.muted },
  label: { fontSize: 14, fontWeight: '700', color: c.text },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  shrink: { flexShrink: 1 },
  error: { fontSize: 14, color: c.error },
  field: { gap: 6 },
  input: { minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 14, paddingHorizontal: 14, fontSize: 16, color: c.text, backgroundColor: c.card },
  button: { minHeight: 48, paddingHorizontal: 14, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accent },
  disabled: { opacity: 0.5 },
  buttonText: { color: c.onAccent, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  // La acción secundaria: también un botón, más suave que el principal.
  link: { minHeight: 48, paddingHorizontal: 14, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.soft },
  linkText: { color: c.accent, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  row: { minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, backgroundColor: c.card, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 12, elevation: 1, shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } },
  groupedRow: { minHeight: 56, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  cardRow: { minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  groupedCard: { padding: 14, gap: 10 },
  group: { backgroundColor: c.card, borderRadius: 20, overflow: 'hidden', elevation: 1, shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } },
  divider: { borderTopWidth: 1, borderTopColor: c.line },
  circle: { width: 40, height: 40, borderRadius: 14, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 16, fontWeight: '700', color: c.text },
  oneLine: { flexWrap: 'nowrap' },
  rowText: { flex: 1 },
  // Con letra grande el importe baja de renglón en vez de apretar el texto.
  rowTextLarge: { flexGrow: 1, flexShrink: 1, flexBasis: 140 },
  rowAmount: { flexShrink: 0, marginLeft: 'auto', fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'], color: c.text },
  positive: { color: c.positive },
  amountWithNote: { flexShrink: 0, maxWidth: '45%', marginLeft: 'auto', alignItems: 'flex-end' },
  note: { fontSize: 12, color: c.muted, maxWidth: '100%' },
  empty: { alignItems: 'center' },
  center: { textAlign: 'center' },
  rowLabel: { fontSize: 16, color: c.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 48, minWidth: 48, paddingHorizontal: 14, borderRadius: 24, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  chipSelected: { backgroundColor: c.accent, borderColor: c.accent },
  chipText: { fontSize: 15, color: c.text },
  chipTextSelected: { color: c.onAccent },
}));
