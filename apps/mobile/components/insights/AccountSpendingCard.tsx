import { accountTypeLabels, type AccountSpendingRow } from '@firebuddy/shared';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/tokens';
import { usePrivacy } from '@/lib/privacy';
import { useTheme } from '@/lib/theme';

import { Card, CardHeader } from '../ui/Card';
import { AppText } from '../ui/Text';

/** Spending from each account (cards, banks, cash) in the Insights range, most used first (PRD 5.2 item 7). */
export function AccountSpendingCard({ rows, periodLabel }: { rows: readonly AccountSpendingRow[]; periodLabel: string }) {
  const { theme } = useTheme();
  const { reportMoney: money, percent } = usePrivacy();

  return (
    <Card>
      <CardHeader title="Spending by account" subtitle={periodLabel} />
      {rows.length ? (
        <View style={styles.list}>
          {rows.map((row) => (
            <View key={row.account.id} style={styles.row}>
              <View style={styles.top}>
                <AppText variant="bodySmall" numberOfLines={2} style={styles.name}>
                  {row.account.name}{row.account.lastFour ? ` ··${row.account.lastFour}` : ''}
                </AppText>
                <AppText variant="amountSmall" numberOfLines={1} style={styles.amount}>{money(row.amount)}</AppText>
              </View>
              <View style={[styles.track, { backgroundColor: theme.surface2 }]}>
                <View style={[styles.fill, { width: `${Math.max(row.share * 100, 2)}%`, backgroundColor: row.account.color }]} />
              </View>
              <AppText variant="caption" tone="ink2">
                {percent(row.share)} · {accountTypeLabels[row.account.type]} · {row.count} expense{row.count === 1 ? '' : 's'}{row.account.archivedAt ? ' · Archived' : ''}
              </AppText>
            </View>
          ))}
        </View>
      ) : (
        <AppText variant="bodySmall" tone="ink2">No expenses in this range.</AppText>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  row: { gap: 6 },
  top: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  name: { flex: 1, minWidth: 0 },
  amount: { flexShrink: 0 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
