import { canMovePositionKind, formatShortDate, isAccountBalancePosition, moveTargetTypes, type Account, type WealthHistoryEntry, type WealthPosition, type WealthPositionType } from '@firebuddy/shared';
import { useRouter } from 'expo-router';
import { Archive, ArrowLeftRight, ArrowRightLeft, CreditCard, Landmark, Pencil, Plus, Trash2, TrendingUp } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AccountDeleteSheet } from '@/components/accounts/AccountDeleteSheet';
import { Screen } from '@/components/layout/Screen';
import { PositionRow } from '@/components/wealth/PositionRow';
import { PositionEditSheet, WealthAddSheet, typeLabel, type AddTab } from '@/components/wealth/WealthSheets';
import { positionIcon } from '@/components/wealth/position-icons';
import { CardDebtSheet } from '@/components/wealth/CardDebtSheet';
import { CardCloseSheet } from '@/components/wealth/CardCloseSheet';
import { TransferSheet } from '@/components/wealth/TransferSheet';
import { transferChoices } from '@/lib/transfers';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { Doudou } from '@/components/brand/Doudou';
import { IconButton } from '@/components/ui/IconButton';
import { InfoButton } from '@/components/ui/InfoButton';
import { PageToolbar } from '@/components/ui/PageToolbar';
import { AppText } from '@/components/ui/Text';
import { layout, spacing } from '@/constants/tokens';
import { useAccountUsage } from '@/hooks/use-accounts';
import { useWealth, type PositionView } from '@/hooks/use-wealth';
import { useFireBuddy } from '@/lib/fire-buddy-store';
import { usePrivacy } from '@/lib/privacy';
import { useTheme } from '@/lib/theme';
import { useRegion, useUserProfile } from '@/lib/user-profile';
import { ESTIMATED_HELP, FI_ASSETS_HELP, NET_WORTH_HELP } from '@/lib/wealth-display';
import { AssetBreakdown, HeroRow } from '@/components/wealth/WealthHeroFigures';
import { CARD_POSITION_PREFIX } from '@/lib/card-debt';

/** The caption on each Recent updates row. */
const HISTORY_LABELS: Record<WealthHistoryEntry['kind'], string> = {
  value: 'Value',
  contribution: 'Contribution',
  archived: 'Archived',
  card_archived: 'Card archived',
  card_deleted: 'Card deleted',
  account_deleted: 'Account deleted',
  account_added: 'Account added',
  card_added: 'Card added',
};

/**
 * Balance sheet positions, separate from payment accounts and transactions. Every value is a
 * dated snapshot; FIRE Planner reads the latest one for each asset in the plan, so an edit here
 * flows straight into the projection.
 */
export default function WealthScreen() {
  const { hydrated: profileReady, wealthTipSeenAt, markWealthTipSeen } = useUserProfile();
  const router = useRouter();
  const { theme } = useTheme();
  const { money, reportMoney, reportSignedMoney } = usePrivacy();
  const { isSingapore } = useRegion();
  const wealth = useWealth();
  const { accounts, positions, transactions, recurringRules, addPosition, updatePosition, archivePosition, movePositionKind, deletePosition, deleteAccount, addSnapshot, deleteSnapshot, addContribution, deleteContribution, adoptAccountBalance, notify } = useFireBuddy();
  const { accountDeleteBlock } = useAccountUsage();
  // Accounts and Wealth items money can move between (owner, 29 Nov 2026).
  const places = transferChoices(accounts, positions, () => '');
  const canTransferFrom = (key: string) => places.length >= 2 && places.some((item) => item.key === key);
  const [addOpen, setAddOpen] = useState(false);
  const [addTab, setAddTab] = useState<AddTab>('asset');
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [editing, setEditing] = useState<WealthPosition | null>(null);
  const [card, setCard] = useState<(typeof wealth.liabilityRows)[number] | null>(null);
  const [archiving, setArchiving] = useState<WealthPosition | null>(null);
  const [closingCard, setClosingCard] = useState<(typeof wealth.liabilityRows)[number] | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  // Set when Transfer is started from a row's ⋯ menu, so that account or item is the From.
  const [transferFrom, setTransferFrom] = useState<string | null>(null);
  const [removing, setRemoving] = useState<(typeof wealth.history)[number] | null>(null);
  // The ⋯ menu for one row, and what it can lead to (owner, 28 Nov 2026).
  const [menuFor, setMenuFor] = useState<PositionView | null>(null);
  const [deletingPosition, setDeletingPosition] = useState<WealthPosition | null>(null);
  const [deletingAccount, setDeletingAccount] = useState<Account | null>(null);
  // Moving between Assets and Debts asks first (owner, 29 Nov 2026).
  const [moving, setMoving] = useState<PositionView | null>(null);
  // The type picked for a move waits here while "Save changes?" asks (owner, 5 Dec 2026).
  const [moveTo, setMoveTo] = useState<{ row: PositionView; type: WealthPositionType } | null>(null);

  const openAdd = (tab: AddTab) => {
    setAddTab(tab);
    setAddMenuOpen(false);
    setAddOpen(true);
  };
  const editingLatest = editing ? wealth.latest.get(editing.id) : undefined;

  const isCardRow = (position: WealthPosition) => position.positionType === 'credit_card' && Boolean(position.linkedAccountId);
  const openRow = (row: PositionView) => (isCardRow(row.position) ? setCard(row) : setEditing(row.position));
  const rowFor = (position: WealthPosition) => [...wealth.assetRows, ...wealth.liabilityRows].find((item) => item.position.id === position.id) ?? null;

  /**
   * One menu per row, shared by the row's ⋯ and its sheet's ⋯. Every row offers Edit, Transfer
   * money and Move to the other list (owner, 29 Nov 2026), except a card, which is paid from its
   * own sheet and closed with Archive or delete card. A row that follows an account deletes the
   * account; any other item is archived or deleted on its own.
   */
  function menuActions(row: PositionView) {
    const { position, isLiability } = row;
    const edit = { label: 'Edit', icon: Pencil, onSelect: () => openRow(row) };
    if (isCardRow(position)) {
      return [
        edit,
        { label: 'Pay this card', icon: ArrowRightLeft, onSelect: () => setCard(row) },
        { label: 'Archive or delete card', icon: CreditCard, onSelect: () => setClosingCard(row) },
      ];
    }
    const account = position.linkedAccountId ? accounts.find((item) => item.id === position.linkedAccountId) ?? null : null;
    const from = account ? `account:${account.id}` : `position:${position.id}`;
    const shared = [
      edit,
      ...(canTransferFrom(from) ? [{ label: 'Transfer money', icon: ArrowRightLeft, onSelect: () => { setTransferFrom(from); setTransferOpen(true); } }] : []),
      ...(canMovePositionKind(position) ? [{ label: isLiability ? 'Move to Assets' : 'Move to Debts', icon: ArrowLeftRight, onSelect: () => setMoving(row) }] : []),
    ];
    if (account) {
      const blocked = accountDeleteBlock(account);
      return [
        ...shared,
        ...(isAccountBalancePosition(position) ? [] : [{ label: 'Archive', icon: Archive, onSelect: () => setArchiving(position) }]),
        { label: 'Delete account', icon: Trash2, tone: 'danger' as const, detail: blocked ?? undefined, disabled: Boolean(blocked), onSelect: () => setDeletingAccount(account) },
      ];
    }
    return [
      ...shared,
      { label: 'Archive', icon: Archive, onSelect: () => setArchiving(position) },
      { label: 'Delete', icon: Trash2, tone: 'danger' as const, onSelect: () => setDeletingPosition(position) },
    ];
  }

  /** What Move to Debts or Move to Assets changes, said while the new type is picked. */
  function moveMessage(row: PositionView) {
    const cleared = row.isLiability ? 'Its debt terms are cleared.' : 'It leaves your FI assets and emergency fund.';
    const account = row.position.linkedAccountId ? ' The account stays for your transactions.' : '';
    return `Pick its new type. It keeps its current value. ${cleared}${account}`;
  }

  /** The "Save changes?" question for a move, in the owner's words (5 Dec 2026). */
  function moveSummary(row: PositionView) {
    const [from, to] = row.isLiability ? ['Debts', 'Assets'] : ['Assets', 'Debts'];
    return `Are you sure you want to change ${row.linkedAccountName ?? row.position.name} from ${from} to ${to}?`;
  }

  /** Short hints under each type in the Move picker. */
  const MOVE_TYPE_DETAILS: Partial<Record<WealthPositionType, string>> = {
    mortgage: 'Home loan',
    loan: 'Car, study or personal loan',
    credit_card: 'Also adds a card in Accounts',
    cash: 'Money you can use now',
    investment: 'Stocks, funds or crypto',
    property: 'Home or land',
  };

  return (
    <Screen>
      <PageToolbar
        title="Wealth"
        onBack={() => router.back()}
        trailing={<IconButton icon={Plus} tone="bordered" accessibilityLabel="Add to your wealth" onPress={() => setAddMenuOpen(true)} />}
      />

      <Card tone="hero" style={styles.hero}>
        <View style={styles.heroMetaLabel}>
          <AppText variant="overline" tone="heroMuted">{wealth.missingValues ? 'Partial net worth' : wealth.estimatedValues ? 'Estimated net worth' : 'Net worth'}</AppText>
          <InfoButton title="Net worth" body={wealth.estimatedValues ? `${NET_WORTH_HELP} ${ESTIMATED_HELP}` : NET_WORTH_HELP} tone="hero" />
        </View>
        <AppText variant="heroFigure" tone="hero" numberOfLines={1} adjustsFontSizeToFit>{wealth.hasValuedPositions ? reportSignedMoney(wealth.netWorth, 0) : '—'}</AppText>
        {wealth.missingValues ? <Button label="Add current balance" variant="primary" onPress={() => {
          const missing = [...wealth.assetRows, ...wealth.liabilityRows].find((row) => row.balance === null);
          if (!missing) return;
          if (missing.position.positionType === 'credit_card' && missing.position.linkedAccountId) setCard(missing);
          else setEditing(missing.position);
        }} /> : null}
        {/* Label left, amount right on every row, so figures line up; the bar splits assets by type (owner, 7 Nov 2026). */}
        <View style={[styles.heroSection, { borderTopColor: theme.heroLine }]}>
          <HeroRow strong label="Assets" amount={reportSignedMoney(wealth.assetTotal, 0)} />
          <AssetBreakdown groups={wealth.assetBreakdown} isSingapore={isSingapore} />
        </View>
        <View style={[styles.heroSection, { borderTopColor: theme.heroLine }]}>
          {wealth.liabilities.length ? <HeroRow strong label="Debts" amount={reportMoney(wealth.liabilityTotal, 0)} /> : null}
          <HeroRow
            strong
            label={wealth.fiMissingValues ? 'FI assets (partial)' : 'FI assets'}
            info={<InfoButton title="FI assets" body={FI_ASSETS_HELP} tone="hero" />}
            amount={reportSignedMoney(wealth.fiAssetTotal, 0)}
          />
        </View>
      </Card>

      <Card padded={false}>
        <CardHeader title="Assets" subtitle={wealth.assets.length ? reportSignedMoney(wealth.assetTotal, 0) : 'Nothing recorded yet'} style={styles.listHeader} action={<Button label="Add" variant="text" size="compact" icon={TrendingUp} onPress={() => openAdd('asset')} />} />
        {wealth.assetRows.length === 0 ? (
          <AppText variant="bodySmall" tone="ink2" style={styles.emptyCopy}>{isSingapore ? 'Add cash, investments, property or CPF.' : 'Add cash, investments, property or a pension.'}</AppText>
        ) : wealth.assetRows.map((row, index) => <PositionRow key={row.position.id} row={row} first={index === 0} onPress={() => openRow(row)} onMore={() => setMenuFor(row)} />)}
      </Card>

      {/* Debts always have their own section and Add button, even when empty (owner, 31 Oct 2026). */}
      <Card padded={false}>
        <CardHeader title="Debts" subtitle={wealth.liabilityRows.length ? reportMoney(wealth.liabilityTotal, 0) : 'Nothing recorded yet'} style={styles.listHeader} action={<Button label="Add" variant="text" size="compact" icon={Landmark} onPress={() => openAdd('debt')} />} />
        {wealth.liabilityRows.length === 0 ? (
          <AppText variant="bodySmall" tone="ink2" style={styles.emptyCopy}>Add a mortgage, loan or credit card.</AppText>
        ) : wealth.liabilityRows.map((row, index) => <PositionRow key={row.position.id} row={row} first={index === 0} onPress={() => openRow(row)} onMore={() => setMenuFor(row)} />)}
      </Card>

      {wealth.history.length ? <Card padded={false}>
        <CardHeader title="Recent updates" style={styles.listHeader} />
        {wealth.history.map((item, index) => (
          <View key={`${item.kind}-${item.id}`} style={[styles.historyRow, index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line } : null]}>
            <View style={styles.historyCopy}>
              <AppText variant="bodyMedium" numberOfLines={1}>{wealth.positionName(item.positionId)}</AppText>
              <AppText variant="caption" tone="ink2">{HISTORY_LABELS[item.kind]} · {formatShortDate(item.date)}</AppText>
            </View>
            {/* An archive or a deleted card is a record of what happened, with no amount to remove. */}
            {item.kind === 'value' || item.kind === 'contribution' ? <>
              <AppText variant="amount">{money(Number(item.amount), 0)}</AppText>
              <IconButton icon={Trash2} size="compact" iconSize={17} accessibilityLabel={`Delete ${item.kind}`} onPress={() => setRemoving(item)} />
            </> : null}
          </View>
        ))}
      </Card> : null}

      <ActionSheet
        open={addMenuOpen}
        onClose={() => setAddMenuOpen(false)}
        title="Add to your wealth"
        actions={[
          { label: 'Add asset', detail: isSingapore ? 'Cash, investments, property or CPF' : 'Cash, investments, property or a retirement account', icon: TrendingUp, onSelect: () => openAdd('asset') },
          { label: 'Add debt', detail: 'Mortgage, loan or credit card', icon: Landmark, onSelect: () => openAdd('debt') },
          { label: 'Transfer', detail: 'Between accounts and Wealth items', icon: ArrowRightLeft, onSelect: () => { setAddMenuOpen(false); setTransferFrom(null); setTransferOpen(true); } },
          { label: 'Record contribution', detail: 'Money moved into an FI asset', icon: Plus, onSelect: () => openAdd('contribution'), disabled: wealth.fiAssets.length === 0 },
        ]}
      />
      <WealthAddSheet
        open={addOpen}
        initialTab={addTab}
        fiAssets={wealth.fiAssets}
        onClose={() => setAddOpen(false)}
        onAddPosition={(input, snapshot) => { addPosition(input, snapshot); notify(`${input.name} added.`); }}
        onAddContribution={(input) => { addContribution(input); notify('Contribution recorded.'); }}
      />
      <PositionEditSheet
        position={editing}
        latestAmount={editingLatest?.amount ?? null}
        latestDate={editingLatest?.valueDate ?? null}
        onClose={() => setEditing(null)}
        onSave={(id, changes, snapshot) => {
          // An account's automatic balance becomes a stored balance only when something is saved, so
          // opening it just to look never freezes its value.
          // A setting changed on an estimated account (such as Emergency fund) keeps the value shown as
          // today's balance, so the change is not dropped.
          const balance = snapshot ?? (editing && isAccountBalancePosition(editing) && editingLatest && Object.keys(changes).length
            ? { valueDate: wealth.today, amount: editingLatest.amount } : null);
          if (editing && isAccountBalancePosition(editing) && !balance) return;
          const adopted = editing && isAccountBalancePosition(editing) && balance ? adoptAccountBalance(editing, balance) : null;
          const target = adopted?.id ?? id;
          if (Object.keys(changes).length) updatePosition(target, changes);
          if (snapshot && !adopted) addSnapshot(target, snapshot);
          notify('Changes saved.');
        }}
        // One sheet at a time: the edit sheet closes and the same ⋯ menu as the row opens.
        onMore={editing && rowFor(editing) ? () => { const row = rowFor(editing); setEditing(null); setMenuFor(row); } : undefined}
      />
      <ActionSheet
        open={Boolean(menuFor)}
        onClose={() => setMenuFor(null)}
        title={menuFor ? menuFor.linkedAccountName ?? menuFor.position.name : undefined}
        actions={menuFor ? menuActions(menuFor) : []}
      />
      <ConfirmDialog
        open={Boolean(deletingPosition)}
        title="Delete this item?"
        message={deletingPosition ? `“${deletingPosition.name}” and all its values are removed from Wealth and the FIRE plan. This cannot be undone. Archive keeps its history instead.` : ''}
        confirmLabel="Delete"
        onCancel={() => setDeletingPosition(null)}
        onConfirm={() => {
          if (deletingPosition) {
            deletePosition(deletingPosition.id);
            notify(`${deletingPosition.name} deleted.`);
          }
          setDeletingPosition(null);
        }}
      />
      <AccountDeleteSheet
        account={deletingAccount}
        accounts={accounts}
        transactions={transactions}
        ruleAccountIds={recurringRules.map((rule) => rule.template.accountId)}
        onCancel={() => setDeletingAccount(null)}
        onConfirm={(moveTo) => {
          if (deletingAccount) {
            const target = moveTo ? accounts.find((item) => item.id === moveTo) : null;
            const deleted = deleteAccount(deletingAccount.id, moveTo);
            notify(!deleted ? `${deletingAccount.name} was kept.` : target ? `${deletingAccount.name} deleted. Its transactions moved to ${target.name}.` : `${deletingAccount.name} deleted.`);
          }
          setDeletingAccount(null);
        }}
      />
      <CardDebtSheet
        row={card ? wealth.liabilityRows.find((item) => item.position.linkedAccountId === card.position.linkedAccountId) ?? card : null}
        onClose={() => setCard(null)}
        onEdit={card && !card.position.id.startsWith(CARD_POSITION_PREFIX) ? () => { setEditing(card.position); setCard(null); } : undefined}
        onCloseCard={() => { const current = card ? wealth.liabilityRows.find((item) => item.position.linkedAccountId === card.position.linkedAccountId) ?? card : null; setCard(null); setClosingCard(current); }}
      />
      <CardCloseSheet row={closingCard} onClose={() => setClosingCard(null)} onDone={() => setClosingCard(null)} />
      <TransferSheet open={transferOpen} from={transferFrom} onClose={() => setTransferOpen(false)} />
      {/* Moving asks which type it becomes, so nothing is left as Other to fix later (owner, 1 Dec 2026). */}
      <ActionSheet
        open={Boolean(moving)}
        onClose={() => setMoving(null)}
        title={moving ? `Move “${moving.linkedAccountName ?? moving.position.name}” to ${moving.isLiability ? 'Assets' : 'Debts'}` : undefined}
        description={moving ? moveMessage(moving) : undefined}
        actions={moving ? moveTargetTypes(moving.position.positionKind).map((type) => ({
          key: type,
          label: typeLabel(type),
          detail: MOVE_TYPE_DETAILS[type],
          icon: positionIcon(type, moving.isLiability ? 'asset' : 'liability'),
          onSelect: () => {
            setMoveTo({ row: moving, type });
            setMoving(null);
          },
        })) : []}
      />
      <ConfirmDialog
        open={Boolean(moveTo)}
        message={moveTo ? moveSummary(moveTo.row) : ''}
        confirmLabel="Save"
        tone="primary"
        onCancel={() => setMoveTo(null)}
        onConfirm={() => {
          if (moveTo) {
            const { row, type } = moveTo;
            movePositionKind(row.position.id, type);
            notify(`${row.linkedAccountName ?? row.position.name} moved to ${row.isLiability ? 'Assets' : 'Debts'} as ${typeLabel(type)}.`);
          }
          setMoveTo(null);
        }}
      />
      <ConfirmDialog
        open={Boolean(archiving)}
        title="Archive position?"
        message={archiving ? `“${archiving.name}” leaves your net worth and the FIRE plan. Its history is kept.` : ''}
        confirmLabel="Archive"
        onCancel={() => setArchiving(null)}
        onConfirm={() => {
          if (archiving) {
            archivePosition(archiving.id);
            setEditing(null);
            notify(`${archiving.name} archived.`);
          }
          setArchiving(null);
        }}
      />
      <ConfirmDialog
        open={Boolean(removing)}
        title={removing?.kind === 'value' ? 'Delete this value?' : 'Delete this contribution?'}
        message={removing ? `${money(Number(removing.amount), 0)} on ${formatShortDate(removing.date)} will be removed. This cannot be undone.` : ''}
        confirmLabel="Delete"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) {
            if (removing.kind === 'value') deleteSnapshot(removing.id);
            else deleteContribution(removing.id);
            notify(removing.kind === 'value' ? 'Value deleted.' : 'Contribution deleted.');
          }
          setRemoving(null);
        }}
      />
      {/* One-time tip on the first visit (owner, 10 Oct 2026): accounts appear here by themselves. */}
      <Dialog
        open={profileReady && !wealthTipSeenAt}
        onClose={markWealthTipSeen}
        footer={<Button label="Got it" variant="primary" block onPress={markWealthTipSeen} />}
      >
        <View style={styles.tipBody}>
          <Doudou pose="point" size={72} motion="idle" />
          <AppText variant="sheetTitle" align="center">Your accounts are here</AppText>
          <AppText variant="body" tone="ink2" align="center">
            Your accounts appear here. Tap an account to add its current balance. Only confirmed balances count toward net worth.
          </AppText>
        </View>
      </Dialog>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tipBody: {
    alignItems: 'center',
    gap: spacing.md,
  },
  hero: {
    padding: 22,
    gap: 4,
  },
  heroSection: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  heroMetaLabel: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  listHeader: {
    paddingHorizontal: layout.cardPad,
    paddingTop: layout.cardPad,
    marginBottom: spacing.sm,
  },
  emptyCopy: {
    paddingHorizontal: layout.cardPad,
    paddingBottom: layout.cardPad,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    paddingVertical: spacing.sm,
    minHeight: 56,
  },
  historyCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
});
