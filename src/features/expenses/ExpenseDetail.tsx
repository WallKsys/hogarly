import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { canEditExpense } from '@/domain/permissions';
import { refundExceeds } from '@/domain/refund';
import { useSession } from '@/features/auth/SessionProvider';
import {
  deletePurchase, expenseKey, fetchPurchase, fetchRefundsOf, moveToNextStatement, refundsKey,
} from '@/features/expenses/api';
import { EditPurchase } from '@/features/expenses/EditPurchase';
import { scopeChoices, type EditScope } from '@/features/expenses/scopes';
import { categoriesKey, fetchCategories } from '@/features/household/categories';
import { useMembers } from '@/features/members/useMembers';
import { fetchMethods, methodsKey } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { errorText } from '@/lib/api';
import { CategoryBadge } from '@/ui/CategoryBadge';
import { BigFigure, Button, Chips, Circle, Empty, ErrorText, Group, Help, InfoRow, Initial, LinkButton } from '@/ui/controls';
import { Action, ActionBar } from '@/ui/ActionBar';
import { QueryStatus } from '@/ui/QueryStatus';
import type { IconGroup } from '@/ui/categoryIconSet';
import { Icon, type IconName } from '@/ui/Icon';
import { useTheme } from '@/ui/theme';
import { useSave } from '@/ui/useSave';

const scopeLabel: Record<EditScope, string> = { this: es.expenses.scopeThis, following: es.expenses.scopeFollowing, all: es.expenses.scopeAll };
const scopeOptions = (choices: EditScope[]) => choices.map((value) => ({ value, label: scopeLabel[value] }));

/** Una compra con sus cuotas: quién la cargó, cómo se reparte, y editarla, borrarla o moverla de resumen. */
export function ExpenseDetail({ purchaseId, onDone }: {
  purchaseId: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const { userId } = useSession();
  const { query: membersQuery, me } = useMembers();
  const list = useQuery({ queryKey: expenseKey(userId, purchaseId), queryFn: () => fetchPurchase(purchaseId) });
  const refunds = useQuery({ queryKey: refundsKey(userId, purchaseId), queryFn: () => fetchRefundsOf(purchaseId) });
  const refundOfId = list.data?.[0]?.refundOfId ?? null;
  const original = useQuery({ queryKey: expenseKey(userId, refundOfId), queryFn: () => fetchPurchase(refundOfId!), enabled: refundOfId !== null });
  const methods = useQuery({ queryKey: methodsKey(userId), queryFn: fetchMethods });
  // Solo para el ícono: sin ellas la fila se ve igual, con la inicial.
  const categories = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const { colors } = useTheme();
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const [picked, setPicked] = useState<number | null>(null);
  const [scope, setScope] = useState<EditScope | null>(null);
  const remove = useSave((input: Parameters<typeof deletePurchase>[0]) => deletePurchase(input), () => onDone());
  const move = useSave((input: Parameters<typeof moveToNextStatement>[0]) => moveToNextStatement(input));

  const household = membersQuery.data;
  if (!list.data || !household || !methods.data) {
    return <QueryStatus query={[list, membersQuery, methods].find((q) => !q.data) ?? list} />;
  }
  const expenses = list.data;
  if (expenses.length === 0) {
    return (
      <>
        <Empty>{es.expenses.gone}</Empty>
        <Button label={es.expenses.back} onPress={onDone} />
      </>
    );
  }
  const selected = expenses.find((e) => e.installmentNumber === picked) ?? expenses[0]!;
  const first = expenses[0]!;
  const nameOf = (id: string) => household.members.find((m) => m.id === id)?.name ?? '';
  // Las cuotas y los reintegros de una compra van en su moneda.
  const money = (minor: number) => formatMoney(minor, first.currencyCode);
  const refundList = refunds.data ?? [];
  const refundedMinor = refundList.reduce((sum, e) => sum + e.amountMinor, 0);
  const cost = expenses.reduce((sum, e) => sum + e.amountMinor, 0);
  const hasStatements = methods.data.find((m) => m.id === first.methodId)?.hasStatements ?? false;

  // Quien llama puede si puede con cada cuota; quien cargó y ya salió no está en la lista: decide el servidor.
  const author = household.members.find((m) => m.id === first.createdById);
  const canEdit = me !== undefined && (author ? expenses.every((e) => canEditExpense(me, author, e.scope)) : me.role === 'admin');

  const choices = scopeChoices(selected.installmentNumber, selected.installmentCount);
  const chosen = scope && choices.includes(scope) ? scope : choices[0]!;
  // La compra se queda sin cuotas: ahí se pregunta qué hacer con sus reintegros.
  const wholePurchase = chosen === 'all' || expenses.length === 1 || (chosen === 'following' && selected.installmentNumber === first.installmentNumber);
  const askRefunds = wholePurchase && !first.isRefund && refundList.length > 0;
  // Sin saber si hay reintegros no se confirma: se perdería la pregunta.
  const refundsKnown = first.isRefund || !wholePurchase || !refunds.isPending;
  const confirm = (refundsChoice?: 'keep' | 'delete') => remove.mutate({
    purchaseId, version: selected.version, scope: chosen, installmentNumber: selected.installmentNumber, ...(refundsChoice && { refunds: refundsChoice }),
  });

  if (mode === 'edit') {
    return (
      <EditPurchase
        expenses={expenses} selected={selected} hasRefunds={!first.isRefund && refundList.length > 0} household={household}
        onClose={() => setMode('view')}
      />
    );
  }
  if (mode === 'delete') {
    return (
      <>
        <Help>{es.expenses.confirmDelete}</Help>
        {choices.length > 1 && <Chips label={es.expenses.scope} options={scopeOptions(choices)} value={chosen} onChange={setScope} />}
        <ErrorText>{errorText(remove.error)}</ErrorText>
        {askRefunds ? (
          <>
            <Help>{es.expenses.deleteRefundsQuestion(refundList.length)}</Help>
            <Button label={es.expenses.deleteWithRefunds} disabled={remove.isPending} onPress={() => confirm('delete')} />
            <Button label={es.expenses.keepRefunds} disabled={remove.isPending} onPress={() => confirm('keep')} />
          </>
        ) : <Button label={es.expenses.confirmDelete} disabled={remove.isPending || !refundsKnown} onPress={() => confirm()} />}
        <LinkButton label={es.expenses.cancel} onPress={() => setMode('view')} />
      </>
    );
  }
  const category = categories.data?.find((c) => c.id === first.categoryId) ?? { name: first.categoryName };
  const mark = (icon: IconName, tint: IconGroup) => <Circle tint={tint}><Icon name={icon} color={colors.accent} /></Circle>;
  return (
    <>
      <BigFigure label={first.concept ?? first.categoryName} value={money(selected.amountMinor)} />
      {expenses.length > 1 && (
        <Chips
          label={es.expenses.installment}
          options={expenses.map((e) => ({ value: e.installmentNumber, label: `${e.installmentNumber}/${e.installmentCount}` }))}
          value={selected.installmentNumber}
          onChange={setPicked}
        />
      )}
      {first.isRefund && refundOfId !== null && (original.data?.length
        ? <LinkButton label={es.expenses.refundOf(original.data[0]!.concept ?? original.data[0]!.categoryName)} onPress={() => router.push(`/gasto/${refundOfId}`)} />
        : original.data ? <Help>{es.expenses.refundOfHidden}</Help> : null)}
      <Group>
        <InfoRow label={first.categoryName} detail={es.expenses.category} leading={<CategoryBadge category={category} />} />
        <InfoRow label={first.methodName} detail={es.expenses.method} leading={mark('credit-card-outline', 'trabajo')} />
        <InfoRow label={formatDate(first.purchasedOn)} detail={es.expenses.date} leading={mark('calendar-month-outline', 'ocio')} />
        <InfoRow label={nameOf(first.createdById)} detail={es.expenses.createdByLabel} leading={mark('account-edit-outline', 'ropa')} />
        <InfoRow label={nameOf(first.paidById)} detail={es.expenses.paidBy} leading={mark('cash', 'servicios')} />
        {first.visibility === 'private' && <InfoRow label={es.expenses.private} leading={mark('lock-outline', 'varios')} />}
      </Group>
      <Group title={es.expenses.split}>
        {selected.shares.map((s) => (
          <InfoRow key={s.memberId} label={nameOf(s.memberId)} leading={<Initial name={nameOf(s.memberId)} />} amount={money(s.amountMinor)} />
        ))}
      </Group>
      {!first.isRefund && refundList.length > 0 && (
        <>
          <Group title={es.expenses.refunds}>
            {refundList.map((e) => <InfoRow key={e.id} label={e.concept ?? e.categoryName} detail={formatDate(e.purchasedOn)} amount={money(e.amountMinor)} />)}
          </Group>
          <Help>{es.expenses.refundedTotal(money(refundedMinor))}</Help>
          {refundExceeds(cost, refundList.map((e) => -e.amountMinor), 0) && <Help>{es.expenses.refundsExceed}</Help>}
        </>
      )}
      <ActionBar>
        {canEdit && <Action icon="pencil-outline" label={es.actions.edit} name={es.expenses.edit} onPress={() => setMode('edit')} />}
        {!first.isRefund && <Action icon="cash-refund" label={es.actions.refund} name={es.expenses.registerRefund} onPress={() => router.push(`/carga?refundOf=${purchaseId}`)} />}
        {canEdit && hasStatements && (
          <Action
            icon={first.shifted ? 'calendar-arrow-left' : 'calendar-arrow-right'} disabled={move.isPending}
            label={first.shifted ? es.actions.moveBack : es.actions.moveNext} name={first.shifted ? es.expenses.moveBack : es.expenses.moveNext}
            onPress={() => move.mutate({ purchaseId, version: first.version, shifted: !first.shifted })}
          />
        )}
        {canEdit && <Action icon="trash-can-outline" label={es.actions.delete} name={es.expenses.delete} danger onPress={() => setMode('delete')} />}
      </ActionBar>
      <ErrorText>{errorText(move.error)}</ErrorText>
    </>
  );
}
