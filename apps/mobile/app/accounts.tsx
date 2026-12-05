import { accountTypeLabel, type Account } from '@firebuddy/shared';
import { useRouter } from 'expo-router';
import { ArrowRightLeft, EllipsisVertical, Pencil, Plus, Star, Trash2, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AccountDeleteSheet } from '@/components/accounts/AccountDeleteSheet';
import { AccountSheet, accountTypeIcons } from '@/components/accounts/AccountSheet';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { TransferSheet } from '@/components/wealth/TransferSheet';
import { Screen } from '@/components/layout/Screen';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { IconButton } from '@/components/ui/IconButton';
import { PageToolbar } from '@/components/ui/PageToolbar';
import { PressOverlay } from '@/components/ui/PressOverlay';
import { AppText } from '@/components/ui/Text';
import { glyphColor, radii, spacing, tint } from '@/constants/tokens';
import { useAccountUsage } from '@/hooks/use-accounts';
import { useFireBuddy } from '@/lib/fire-buddy-store';
import { transferChoices } from '@/lib/transfers';
import { useTheme } from '@/lib/theme';

/** Payment accounts used by transactions. Labels only: no balances, no bank connections. */
export default function AccountsScreen() {
  const router = useRouter();
  const { theme, scheme } = useTheme();
  const { accounts, positions, transactions, recurringRules, addAccount, updateAccount, deleteAccount, setDefaultAccount, notify } = useFireBuddy();
  const { usage, accountDeleteBlock } = useAccountUsage();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  // Held apart from `editing` so the edit sheet closes before the delete sheet opens (one modal at a time).
  const [deleting, setDeleting] = useState<Account | null>(null);
  // The account whose sheet started a transfer; it is the From account.
  const [transferFrom, setTransferFrom] = useState<string | null>(null);
  // Accounts and Wealth items money can move between; a card is paid with a card repayment instead.
  const places = transferChoices(accounts, positions, () => '');
  // The ⋯ menu for one account, from its row or its edit sheet (owner, 28 Nov 2026).
  const [menuFor, setMenuFor] = useState<Account | null>(null);

  /** Edit, Transfer money (cash or bank), Make default, and Delete with the reason it is blocked. */
  function menuActions(account: Account) {
    const blocked = accountDeleteBlock(account);
    return [
      { label: 'Edit', icon: Pencil, onSelect: () => setEditing(account) },
      ...(places.length >= 2 && places.some((item) => item.key === `account:${account.id}`)
        ? [{ label: 'Transfer money', icon: ArrowRightLeft, onSelect: () => setTransferFrom(account.id) }] : []),
      ...(!account.isDefault && !account.archivedAt ? [{
        label: 'Make default', icon: Star, onSelect: () => { setDefaultAccount(account.id); notify(`${account.name} is now your default account.`); },
      }] : []),
      { label: 'Delete account', icon: Trash2, tone: 'danger' as const, detail: blocked ?? undefined, disabled: Boolean(blocked), onSelect: () => setDeleting(account) },
    ];
  }

  return (
    <Screen>
      <PageToolbar
        title="Accounts"
        description="Manage the accounts used by your transactions."
        onBack={() => router.back()}
        trailing={<IconButton icon={Plus} tone="bordered" accessibilityLabel="Add account" onPress={() => setAdding(true)} />}
      />

      <Card padded={false}>
        {accounts.length ? accounts.map((account, index) => {
          const Icon = accountTypeIcons[account.type];
          const count = usage.get(account.id) ?? 0;
          return (
            <View key={account.id} style={[styles.outer, index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line } : null]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit ${account.name}`}
              onPress={() => setEditing(account)}
              style={styles.row}
            >
              {({ pressed }) => (
                <>
                  <PressOverlay pressed={pressed} />
                  <View style={[styles.icon, { backgroundColor: tint(account.color, 0.18) }]}>
                    <Icon size={20} color={glyphColor(account.color, scheme)} strokeWidth={1.9} />
                  </View>
                  <View style={styles.copy}>
                    <View style={styles.nameRow}>
                      <AppText variant="bodySemibold" numberOfLines={1} style={styles.name}>{account.name}</AppText>
                      {account.isDefault ? <Chip label="Default" tone="accent" /> : null}
                      {account.archivedAt ? <Chip label="Archived" /> : null}
                    </View>
                    <AppText variant="caption" tone="ink2" numberOfLines={1}>
                      {accountTypeLabel(account.type)}{account.lastFour ? ` ···· ${account.lastFour}` : ''} · {count} transaction{count === 1 ? '' : 's'}
                    </AppText>
                  </View>
                </>
              )}
            </Pressable>
            <IconButton icon={EllipsisVertical} size="compact" iconSize={18} accessibilityLabel={`More for ${account.name}`} onPress={() => setMenuFor(account)} style={styles.more} />
            </View>
          );
        }) : (
          <EmptyState icon={Wallet} title="No accounts yet" message="Add the bank account, card or wallet your transactions come from." actionLabel="Add account" onAction={() => setAdding(true)} style={styles.empty} />
        )}
      </Card>

      <AppText variant="caption" tone="ink3" style={styles.footnote}>
        Account balances appear in Wealth. FireBuddy never connects to a bank.
      </AppText>

      <AccountSheet
        open={adding}
        mode="add"
        onClose={() => setAdding(false)}
        onSave={(input, openingDebt) => {
          addAccount(input, openingDebt);
          setAdding(false);
          notify(`${input.name} added.`);
        }}
      />
      <AccountSheet
        open={Boolean(editing)}
        mode="edit"
        initial={editing}
        onClose={() => setEditing(null)}
        onSave={(input) => {
          if (editing) {
            updateAccount(editing.id, input);
            notify(`${input.name} updated.`);
          }
          setEditing(null);
        }}
        // One sheet at a time: the edit sheet closes and the same ⋯ menu as the row opens.
        onMore={() => { const account = editing; setEditing(null); setMenuFor(account); }}
      />
      <ActionSheet
        open={Boolean(menuFor)}
        onClose={() => setMenuFor(null)}
        title={menuFor?.name}
        actions={menuFor ? menuActions(menuFor) : []}
      />
      <TransferSheet open={Boolean(transferFrom)} from={transferFrom ? `account:${transferFrom}` : null} onClose={() => setTransferFrom(null)} />
      <AccountDeleteSheet
        account={deleting}
        accounts={accounts}
        transactions={transactions}
        ruleAccountIds={recurringRules.map((rule) => rule.template.accountId)}
        onCancel={() => setDeleting(null)}
        onConfirm={(moveTo) => {
          if (deleting) {
            const target = moveTo ? accounts.find((account) => account.id === moveTo) : null;
            const deleted = deleteAccount(deleting.id, moveTo);
            notify(!deleted ? `${deleting.name} was kept.` : target ? `${deleting.name} deleted. Its transactions moved to ${target.name}.` : `${deleting.name} deleted.`);
          }
          setDeleting(null);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  outer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: spacing.sm,
  },
  more: {
    marginLeft: -spacing.xs,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 64,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radii.tile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  name: {
    flexShrink: 1,
  },
  empty: {
    paddingVertical: spacing.xxl,
  },
  footnote: {
    paddingHorizontal: spacing.xs,
  },
});
