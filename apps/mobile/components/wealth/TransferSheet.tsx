import { getDeviceDateKey, wealthTypeLabels } from '@firebuddy/shared';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/tokens';
import { useResetWhen } from '@/hooks/use-reset-when';
import { useFireBuddy } from '@/lib/fire-buddy-store';
import { usePrivacy } from '@/lib/privacy';
import { transferChoices } from '@/lib/transfers';

import { ActionSheet } from '../ui/ActionSheet';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { DateField } from '../ui/DateField';
import { AppText } from '../ui/Text';
import { SelectField, TextField } from '../ui/TextField';

/**
 * Move money between accounts and Wealth items, such as bank to investment or bank to a loan
 * (PRD 6.4.2; owner, 29 Nov 2026). Not income or spending. `from` is a choice key such as
 * `account:<id>` or `position:<id>`.
 */
export function TransferSheet({ open, onClose, from = null }: { open: boolean; onClose: () => void; from?: string | null }) {
  const { accounts, positions, addAccountTransfer, notify } = useFireBuddy();
  const { currency } = usePrivacy();
  const choices = transferChoices(accounts, positions, (item) => (item.retirementAccount ? 'Retirement account' : wealthTypeLabels[item.positionType]));
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getDeviceDateKey());
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useResetWhen(open, () => {
    // Started from an item's ⋯ menu: that item sends the money.
    const start = choices.find((item) => item.key === from) ?? choices[0];
    setFromId(start?.key ?? '');
    setToId(choices.find((item) => item.key !== start?.key)?.key ?? '');
    setAmount('');
    setDate(getDeviceDateKey());
    setError(null);
  });

  const name = (key: string) => choices.find((item) => item.key === key)?.name ?? '';
  function save() {
    const result = addAccountTransfer(fromId, toId, amount, date);
    if (result) return setError(result);
    notify('Transfer saved.');
    onClose();
  }

  return <>
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Transfer"
      description="Move money between accounts and Wealth items. Not counted as income or spending."
      footer={<View style={styles.footer}>
        <Button label="Save transfer" variant="primary" block disabled={choices.length < 2} onPress={save} />
        <Button label="Cancel" variant="text" block onPress={onClose} />
      </View>}
    >
      <View style={styles.body}>
        {choices.length < 2 ? <AppText variant="bodySmall" tone="ink2">Add a second account or Wealth item first.</AppText> : null}
        {error ? <AppText variant="bodySmall" tone="danger">{error}</AppText> : null}
        <SelectField label="From" value={name(fromId)} placeholder="Choose" onPress={() => setPicking('from')} />
        <SelectField label="To" value={name(toId)} placeholder="Choose" onPress={() => setPicking('to')} />
        <TextField label={`Amount (${currency})`} value={amount} onChangeText={(text) => { setAmount(text.replace(/[^\d.]/g, '')); setError(null); }} keyboardType="decimal-pad" placeholder="0.00" />
        <DateField label="Date" value={date} onChange={setDate} maximumDate={new Date()} />
      </View>
    </BottomSheet>
    <ActionSheet
      open={picking !== null}
      onClose={() => setPicking(null)}
      title={picking === 'to' ? 'To' : 'From'}
      actions={choices.map((item) => ({
        key: item.key,
        label: item.name,
        detail: item.detail,
        selected: item.key === (picking === 'to' ? toId : fromId),
        onSelect: () => { if (picking === 'to') setToId(item.key); else setFromId(item.key); setError(null); },
      }))}
    />
  </>;
}

const styles = StyleSheet.create({
  body: { gap: spacing.md },
  footer: { gap: spacing.sm },
});
