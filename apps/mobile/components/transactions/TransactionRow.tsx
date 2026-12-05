import type { Account, Category, Transaction } from '@firebuddy/shared';
import { Repeat } from 'lucide-react-native';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/tokens';
import { useTheme } from '@/lib/theme';

import { AmountText } from '../ui/AmountText';
import { CategoryAvatar } from '../ui/CategoryAvatar';
import { PressOverlay } from '../ui/PressOverlay';
import { AppText } from '../ui/Text';

export interface TransactionRowProps {
  transaction: Transaction;
  category?: Category;
  account?: Account;
  /** Line under the amount; defaults to the account name. */
  trailingMeta?: string;
  onPress?: (transaction: Transaction) => void;
  /** Long press: quick actions. There is no visible menu button, so the row keeps the room (owner, 9 Nov 2026). */
  onMenu?: (transaction: Transaction) => void;
  first?: boolean;
}

/**
 * One ledger entry: category tile, then one name on the left and the signed amount over its
 * account on the right. The name is the description, or the category when there is none; the
 * category is not repeated under a name, since the tile shows it and tapping opens the details
 * (owner, 9 Nov 2026).
 */
export const TransactionRow = memo(function TransactionRow({ transaction, category, account, trailingMeta, onPress, onMenu, first = false }: TransactionRowProps) {
  const { theme } = useTheme();
  const categoryName = category?.name ?? 'Uncategorised';
  // A transaction saved without a name carries its category name (or "Unnamed ..."), so it shows the category.
  const description = transaction.description.trim();
  const unnamed = !description || description.toLowerCase() === categoryName.toLowerCase() || /^unnamed (expense|income)$/i.test(description);
  const title = unnamed ? categoryName : description;
  const trailing = trailingMeta ?? account?.name;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unnamed ? `View details for ${title}` : `View details for ${title}, ${categoryName}`}
      onPress={onPress ? () => onPress(transaction) : undefined}
      onLongPress={onMenu ? () => onMenu(transaction) : undefined}
      accessibilityHint={onMenu ? 'Long press for quick actions' : undefined}
      style={[styles.row, !first ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line } : null]}
    >
      {({ pressed }) => (
        <>
          <PressOverlay pressed={pressed && Boolean(onPress)} />
          <CategoryAvatar category={category} size="row" />
          <View style={styles.copy}>
            <AppText variant="bodySemibold" numberOfLines={1} style={styles.title}>{title}</AppText>
            {/* Copies made by a repeating rule carry a small repeat mark. */}
            {transaction.recurringId ? <Repeat size={12} color={theme.ink3} strokeWidth={2.2} accessibilityLabel="Repeats" /> : null}
          </View>
          <View style={styles.trailing}>
            <AmountText amount={transaction.amount} transactionType={transaction.transactionType} numberOfLines={1} />
            {trailing ? <AppText variant="caption" tone="ink2" numberOfLines={1} align="right">{trailing}</AppText> : null}
          </View>
        </>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingVertical: spacing.sm,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    flexShrink: 1,
  },
  trailing: {
    alignItems: 'flex-end',
    gap: 2,
    flexShrink: 0,
    maxWidth: '48%',
  },
});
