import { formatShortDate, getDeviceDateKey, type Account, type Transaction } from '@firebuddy/shared';
import { Pencil } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/tokens';
import type { PositionView } from '@/hooks/use-wealth';
import type { CardRepayment } from '@/lib/card-debt';
import { useFireBuddy } from '@/lib/fire-buddy-store';
import { usePrivacy } from '@/lib/privacy';
import { useResetWhen } from '@/hooks/use-reset-when';

import { ActionSheet } from '../ui/ActionSheet';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { DateField } from '../ui/DateField';
import { IconButton } from '../ui/IconButton';
import { AppText } from '../ui/Text';
import { SelectField, TextField } from '../ui/TextField';

type Mode = 'details' | 'repay' | 'correct';

/** Card activity and the two ways to change a card balance on the device. */
export function CardDebtSheet({ row, onClose, onEdit, onCloseCard }: { row: PositionView | null; onClose: () => void; onEdit?: () => void; onCloseCard?: () => void }) {
  const { accounts, transactions, cardRepayments, snapshots, addCardRepayment, correctCardDebt, notify } = useFireBuddy();
  const { money, currency } = usePrivacy();
  const [mode, setMode] = useState<Mode>('details');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getDeviceDateKey());
  const [payerId, setPayerId] = useState('');
  const [payerOpen, setPayerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const account = row?.position.linkedAccountId ? accounts.find((item) => item.id === row.position.linkedAccountId) : null;
  const payers = accounts.filter((item) => item.type === 'cash' || item.type === 'bank');
  const activity = account ? [
    ...transactions.filter((item) => item.accountId === account.id).map((item: Transaction) => ({ id: item.id, date: item.date, label: item.description, amount: `${item.transactionType === 'expense' ? '+' : '−'}${money(item.amount)}` })),
    ...cardRepayments.filter((item) => item.cardAccountId === account.id).map((item: CardRepayment) => ({ id: item.id, date: item.date, label: `Repayment from ${accounts.find((payer) => payer.id === item.payingAccountId)?.name ?? 'account'}`, amount: `−${money(item.amount)}` })),
    ...snapshots.filter((item) => item.wealthPositionId === row?.position.id).map((item) => ({ id: item.id, date: item.valueDate, label: 'Amount owed set', amount: money(item.amount) })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)) : [];

  useResetWhen(row?.position.id ?? null, () => {
    setMode('details'); setAmount(''); setDate(getDeviceDateKey()); setPayerId(payers[0]?.id ?? ''); setError(null);
  });

  function save() {
    if (!account) return;
    const result = mode === 'repay'
      ? addCardRepayment(account.id, payerId, amount, date)
      : correctCardDebt(account.id, amount, date);
    if (result) return setError(result);
    notify(mode === 'repay' ? 'Repayment recorded.' : 'Card balance updated.');
    onClose();
  }

  return <>
    <BottomSheet
      open={Boolean(row)}
      onClose={onClose}
      title={account?.name ?? 'Credit card'}
      description={mode === 'repay' ? 'Move money from an account to reduce this card debt.' : mode === 'correct' ? 'Set the amount owed on a date you choose.' : 'Card debt and activity'}
      footer={<View style={styles.footer}>
        {mode === 'details' ? <>
          <Button label={row?.balance == null ? 'Add current balance' : 'Repay'} block onPress={() => { setMode(row?.balance == null ? 'correct' : 'repay'); setAmount(''); setError(null); }} />
          {onEdit ? <Button label="Edit debt details" variant="text" block onPress={onEdit} /> : null}
          {onCloseCard ? <Button label="Archive or delete card" variant="text" block onPress={onCloseCard} /> : null}
        </> : <>
          <Button label={mode === 'repay' ? 'Save repayment' : 'Save balance'} block onPress={save} />
          <Button label="Back" variant="text" block onPress={() => setMode('details')} />
        </>}
      </View>}
    >
      {mode === 'details' ? <View style={styles.body}>
        <View style={styles.amountLabel}>
          <AppText variant="overline" tone="ink2">Amount owed</AppText>
          <IconButton icon={Pencil} size="compact" iconSize={17} accessibilityLabel="Edit amount owed" onPress={() => { setMode('correct'); setAmount(row?.balance?.toFixed(2) ?? ''); setError(null); }} />
        </View>
        <AppText variant="heroFigure" tone="expense">{row?.balance == null ? 'Balance needed' : money(row.balance)}</AppText>
        <AppText variant="label">Activity</AppText>
        {activity.length ? activity.slice(0, 20).map((item) => <View key={item.id} style={styles.activity}>
          <View style={styles.activityName}><AppText variant="bodySmall" numberOfLines={2}>{item.label}</AppText><AppText variant="caption" tone="ink2">{formatShortDate(item.date)}</AppText></View>
          <AppText variant="amount">{item.amount}</AppText>
        </View>) : <AppText variant="bodySmall" tone="ink2">No card activity yet.</AppText>}
      </View> : <View style={styles.body}>
        {error ? <AppText variant="bodySmall" tone="danger">{error}</AppText> : null}
        <TextField label={`${mode === 'repay' ? 'Repayment amount' : 'Amount owed'} (${currency})`} value={amount} onChangeText={(text) => { setAmount(text.replace(/[^\d.]/g, '')); setError(null); }} keyboardType="decimal-pad" placeholder="0.00" />
        <DateField label="Date" value={date} onChange={setDate} maximumDate={new Date()} />
        {mode === 'repay' ? <SelectField label="Paying account" value={accounts.find((item) => item.id === payerId)?.name ?? ''} placeholder="Choose an account" onPress={() => setPayerOpen(true)} /> : null}
      </View>}
    </BottomSheet>
    <ActionSheet open={payerOpen} onClose={() => setPayerOpen(false)} title="Paying account" actions={payers.map((payer: Account) => ({ label: payer.name, selected: payer.id === payerId, onSelect: () => setPayerId(payer.id) }))} />
  </>;
}

const styles = StyleSheet.create({
  body: { gap: spacing.md },
  amountLabel: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  footer: { gap: spacing.sm },
  activity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  activityName: { flex: 1, minWidth: 0, gap: 2 },
});
