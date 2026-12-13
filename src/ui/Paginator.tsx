import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { es } from '@/i18n/es';
import { LinkButton } from '@/ui/controls';
import { Icon, type IconName } from '@/ui/Icon';
import { makeStyles, useTheme } from '@/ui/theme';

export type SortOrder = 'desc' | 'asc';

/** Recibe la lista ordenada de más nueva a más vieja (`desc`) y la invierte si se eligió `asc`. */
export function applyOrder<T>(items: readonly T[], order: SortOrder): T[] {
  return order === 'desc' ? [...items] : [...items].reverse();
}

/** Botón compacto para alternar entre más nuevos primero (`desc`) y más viejos primero (`asc`). */
export function SortToggle({ order, onChange }: { order: SortOrder; onChange: (next: SortOrder) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const label = order === 'desc' ? es.pagination.newestFirst : es.pagination.oldestFirst;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onChange(order === 'desc' ? 'asc' : 'desc')}
      style={styles.sortButton}
    >
      <Icon name={order === 'desc' ? 'sort-descending' : 'sort-ascending'} size={18} color={colors.accent} />
      <Text style={styles.sortText}>{label}</Text>
    </Pressable>
  );
}

export type PaginationState<T> = {
  visible: T[];
  page: number;
  totalPages: number;
  totalItems: number;
  showAll: boolean;
  setPage: (page: number) => void;
  toggleShowAll: () => void;
};

/**
 * Paginación en memoria para listas largas. Se reinicia a página 1 al cambiar `resetKey`
 * (por ejemplo, al cambiar de período) y se ajusta sola si la lista se achica.
 */
export function usePagination<T>(items: readonly T[], pageSize: number, resetKey?: string | null): PaginationState<T> {
  const [page, setPage] = useState(1);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setPage(1);
    setShowAll(false);
  }, [resetKey]);

  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const visible = showAll || totalPages <= 1
    ? [...items]
    : items.slice((safePage - 1) * pageSize, safePage * pageSize);

  return {
    visible,
    page: safePage,
    totalPages,
    totalItems,
    showAll,
    setPage: (next) => setPage(Math.min(Math.max(1, next), totalPages)),
    toggleShowAll: () => setShowAll((current) => !current),
  };
}

/** Barra de paginación con flechas y opción "Ver todos". No se dibuja si entra todo en una página. */
export function Paginator({
  page,
  totalPages,
  totalItems,
  showAll,
  onPage,
  onToggleShowAll,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  showAll: boolean;
  onPage: (page: number) => void;
  onToggleShowAll: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();

  if (totalPages <= 1) return null;

  const arrow = (icon: IconName, name: string, onPress: (() => void) | undefined) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      style={[styles.arrow, !onPress && styles.disabled]}
    >
      <Icon name={icon} size={22} color={colors.accent} />
    </Pressable>
  );

  return (
    <View style={styles.wrap}>
      {!showAll ? (
        <View style={styles.row}>
          {arrow('chevron-left', es.pagination.previous, page > 1 ? () => onPage(page - 1) : undefined)}
          <Text style={styles.label}>{es.pagination.page(page, totalPages)}</Text>
          {arrow('chevron-right', es.pagination.next, page < totalPages ? () => onPage(page + 1) : undefined)}
        </View>
      ) : null}
      <LinkButton
        label={showAll ? es.pagination.paginate : es.pagination.showAll(totalItems)}
        onPress={onToggleShowAll}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: 4, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '600', color: c.text },
  arrow: { minWidth: 48, minHeight: 48, borderRadius: 14, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.35 },
  sortButton: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: c.card,
  },
  sortText: { fontSize: 13, fontWeight: '600', color: c.accent },
}));
