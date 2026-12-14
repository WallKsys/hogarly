import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { es } from '@/i18n/es';
import { ErrorText, OutsideCards, useInCard, useInGroup } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { makeStyles, useTheme } from '@/ui/theme';

/** Una hoja que sube desde abajo sobre la pantalla: para elegir sin salir de donde se está. */
export function Sheet({ title, visible, onClose, tall = false, page, children }: {
  title: string;
  visible: boolean;
  onClose: () => void;
  /** Para hojas con campos: quedan arriba y el teclado no los tapa. */
  tall?: boolean;
  /** Cuando el contenido pasa de página: se vuelve a leer desde arriba. */
  page?: string;
  children: ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Modal testID="hoja" visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.root}>
        <Pressable accessible={false} onPress={onClose} style={styles.scrim} />
        <SafeAreaView testID="hoja-contenido" edges={['bottom']} style={[styles.sheet, tall && styles.tall]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={es.nav.close} onPress={onClose} style={styles.close}>
              <Icon name="close" size={24} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView key={page} testID="hoja-cuerpo" contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <OutsideCards>{children}</OutsideCards>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Una fila que muestra lo elegido y abre la hoja para cambiarlo. `error` se lee sin abrirla. */
export function SheetRow({ label, value, error, tall = false, children }: {
  label: string;
  value: string;
  error?: string;
  tall?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const inCard = useInCard();
  const inGroup = useInGroup();
  const close = () => setOpen(false);
  return (
    <View style={!inGroup && styles.field}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={() => setOpen(true)} style={inGroup ? styles.grouped : [styles.row, inCard && styles.inCard]}>
        <Text style={styles.label}>{label}</Text>
        <View style={styles.chosen}>
          <Text style={styles.value}>{value}</Text>
          <Icon name="chevron-right" color={colors.muted} />
        </View>
      </Pressable>
      {inGroup && error ? <View style={styles.groupedError}><ErrorText>{error}</ErrorText></View> : <ErrorText>{error}</ErrorText>}
      <Sheet title={label} visible={open} onClose={close} tall={tall}>{children(close)}</Sheet>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c.scrim },
  sheet: { maxHeight: '85%', backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  tall: { height: '85%' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 4, paddingTop: 8 },
  title: { flex: 1, fontSize: 18, fontWeight: '700', color: c.text },
  close: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' },
  body: { padding: 16, gap: 14 },
  field: { gap: 6 },
  row: { minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, backgroundColor: c.card, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12 },
  grouped: { minHeight: 56, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  groupedError: { paddingHorizontal: 14, paddingBottom: 12 },
  // Sobre una tarjeta del mismo color, sin borde parecería texto suelto.
  inCard: { borderWidth: 1, borderColor: c.line, borderRadius: 14 },
  label: { fontSize: 14, color: c.muted },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  value: { flexShrink: 1, fontSize: 16, color: c.text },
}));
