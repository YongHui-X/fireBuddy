import { checkAccountDeletion } from '@firebuddy/shared';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/tokens';
import { useResetWhen } from '@/hooks/use-reset-when';
import type { PositionView } from '@/hooks/use-wealth';
import { useFireBuddy } from '@/lib/fire-buddy-store';
import { usePrivacy } from '@/lib/privacy';

import { AccountDeleteSheet } from '../accounts/AccountDeleteSheet';
import { ActionSheet } from '../ui/ActionSheet';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { AppText } from '../ui/Text';
import { SelectField, TextField } from '../ui/TextField';

const NEW_DEBT = 'new';

/**
 * Archive or delete a credit card (PRD 6.4.2). Archiving moves what is owed to another debt, then
 * hides the card. Deleting asks what happens to its transactions only when some use it.
 */
export function CardCloseSheet({ row, onClose, onDone }: { row: PositionView | null; onClose: () => void; onDone: () => void }) {
  const { accounts, transactions, positions, recurringRules, archiveCard, deleteCard, notify } = useFireBuddy();
  const { money } = usePrivacy();
  const card = row?.position.linkedAccountId ? accounts.find((item) => item.id === row.position.linkedAccountId) ?? null : null;
  const owed = row?.balance ?? 0;
  const debts = positions.filter((item) => !item.isArchived && item.positionKind === 'liability' && item.linkedAccountId !== card?.id);
  const [target, setTarget] = useState(NEW_DEBT);
  const [newName, setNewName] = useState('');
  const [picking, setPicking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useResetWhen(row?.position.id ?? null, () => {
    setTarget(NEW_DEBT);
    setNewName(card ? `${card.name} balance` : '');
    setError(null);
  });

  const ruleAccountIds = recurringRules.map((rule) => rule.template.accountId);
  function finish(message: string) {
    notify(message);
    onDone();
  }
  function archive() {
    if (!card) return;
    const result = archiveCard(card.id, owed > 0 ? (target === NEW_DEBT ? { newDebtName: newName } : { debtId: target }) : null);
    if (result) return setError(result);
    finish(`${card.name} archived.`);
  }
  function startDelete() {
    if (!card) return;
    const check = checkAccountDeletion(accounts, transactions, card.id, ruleAccountIds);
    if (check.ok && !check.needsTarget) {
      if (deleteCard(card.id, null)) finish(`${card.name} deleted.`);
      return;
    }
    setDeleting(true);
  }

  return <>
    <BottomSheet
      open={Boolean(row) && !deleting}
      onClose={onClose}
      title={card ? `Close ${card.name}` : 'Close card'}
      description="Archive keeps its history. Delete removes the card."
      footer={<View style={styles.footer}>
        <Button label="Archive card" variant="primary" block onPress={archive} />
        <Button label="Delete card" variant="danger" block onPress={startDelete} />
        <Button label="Cancel" variant="text" block onPress={onClose} />
      </View>}
    >
      <View style={styles.body}>
        {error ? <AppText variant="bodySmall" tone="danger">{error}</AppText> : null}
        <AppText variant="overline" tone="ink2">Amount owed</AppText>
        <AppText variant="heroFigure" tone="expense">{money(owed)}</AppText>
        {owed > 0 ? <>
          <SelectField
            label="Move what you owe to"
            value={target === NEW_DEBT ? 'New debt' : debts.find((item) => item.id === target)?.name ?? ''}
            onPress={() => setPicking(true)}
          />
          {target === NEW_DEBT ? <TextField label="New debt name" value={newName} onChangeText={(text) => { setNewName(text); setError(null); }} /> : null}
        </> : null}
      </View>
    </BottomSheet>
    <ActionSheet
      open={picking}
      onClose={() => setPicking(false)}
      title="Move what you owe to"
      actions={[
        { label: 'New debt', selected: target === NEW_DEBT, onSelect: () => setTarget(NEW_DEBT) },
        ...debts.map((item) => ({ label: item.name, selected: item.id === target, onSelect: () => setTarget(item.id) })),
      ]}
    />
    <AccountDeleteSheet
      account={deleting ? card : null}
      accounts={accounts}
      transactions={transactions}
      ruleAccountIds={ruleAccountIds}
      onCancel={() => setDeleting(false)}
      onConfirm={(moveTo) => {
        if (!card) return;
        setDeleting(false);
        if (deleteCard(card.id, moveTo)) finish(`${card.name} deleted.`);
        else notify('Could not delete this card.', 'error');
      }}
      onDeleteAll={() => {
        if (!card) return;
        setDeleting(false);
        if (deleteCard(card.id, null)) finish(`${card.name} and its transactions deleted.`);
        else notify('Choose a new default account first.', 'error');
      }}
    />
  </>;
}

const styles = StyleSheet.create({
  body: { gap: spacing.sm },
  footer: { gap: spacing.sm },
});
