import {
  formatShortDate,
  type CategoryBudgetRow,
  type ExpectedIncome,
  type MonthSummary,
  type SpendingBreakdownRow,
  type Transaction,
} from '@firebuddy/shared';
import { ArrowDownRight, ArrowUpRight, Eye, EyeOff } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { radii, spacing } from '@/constants/tokens';
import { useWealth } from '@/hooks/use-wealth';
import { useFireBuddy } from '@/lib/fire-buddy-store';
import { usePrivacy } from '@/lib/privacy';
import { useTheme } from '@/lib/theme';
import { ESTIMATED_HELP, NET_WORTH_HELP } from '@/lib/wealth-display';

import { DonutChart } from '../charts/DonutChart';
import { TransactionRow } from '../transactions/TransactionRow';
import { Button } from '../ui/Button';
import { Card, CardHeader } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { EmptyState } from '../ui/EmptyState';
import { InfoButton } from '../ui/InfoButton';
import { ProgressTrack } from '../ui/ProgressTrack';
import { AppText } from '../ui/Text';

/**
 * The net worth headline, set straight on the navy hero like a wallet balance: the label with
 * the app-wide privacy eye beside it, the figure in white and this month's change. Only those two
 * figures: totals, debts and FI assets sit in Wealth, which the figure opens (owner, 30 Oct 2026).
 * Reads the latest dated wealth values.
 */
export function NetWorthHeadline({ monthName, onOpenWealth }: { monthName: string; onOpenWealth?: () => void }) {
  const { theme } = useTheme();
  const { reportMoney: money, reportSignedMoney: signedMoney, hidden, toggle } = usePrivacy();
  const { netWorth, monthlyChange, active, missingValues, hasValuedPositions, estimatedValues } = useWealth();
  const EyeIcon = hidden ? EyeOff : Eye;

  return (
    <View style={styles.headline}>
      <View style={styles.headlineLabelRow}>
        <AppText variant="overline" tone="heroMuted">{missingValues ? 'Partial net worth' : estimatedValues ? 'Estimated net worth' : 'Net worth'}</AppText>
        <InfoButton title="Net worth" body={estimatedValues ? `${NET_WORTH_HELP} ${ESTIMATED_HELP}` : NET_WORTH_HELP} tone="hero" />
        {/* A bare icon rather than an IconButton so it sits beside the label; hitSlop keeps the target comfortable. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hidden ? 'Show amounts' : 'Hide amounts'}
          accessibilityState={{ checked: hidden }}
          hitSlop={{ top: 12, bottom: 12, left: 8, right: 12 }}
          onPress={toggle}
          style={({ pressed }) => [styles.headlineEye, pressed ? styles.headlineEyePressed : null]}
        >
          <EyeIcon size={16} color={theme.heroInkMuted} strokeWidth={2} />
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Opens Wealth"
        disabled={!onOpenWealth}
        onPress={onOpenWealth}
        style={({ pressed }) => (pressed ? styles.headlineEyePressed : null)}
      >
        <AppText variant="balance" tone="hero" numberOfLines={1} adjustsFontSizeToFit style={active.length ? { color: theme.homeHero.figure } : undefined}>
          {hasValuedPositions ? signedMoney(netWorth, 0) : '—'}
        </AppText>
      </Pressable>
      <View style={styles.headlineMeta}>
        {monthlyChange !== null ? (
          <Chip
            label={`${hidden ? '' : monthlyChange >= 0 ? '+' : '-'}${money(Math.abs(monthlyChange), 0)} in ${monthName}`}
            tone={hidden ? 'heroNeutral' : monthlyChange >= 0 ? 'heroUp' : 'heroDown'}
            icon={hidden ? undefined : monthlyChange >= 0 ? ArrowUpRight : ArrowDownRight}
            round
          />
        ) : !active.length ? (
          // Net worth comes from Wealth balances, not from logged income, so say where it starts.
          // Kept to caption size on purpose (owner, 8 Oct 2026).
          <AppText variant="caption" tone="heroMuted" accessibilityRole="link" onPress={onOpenWealth} suppressHighlighting>
            Add your savings in Wealth to see your net worth.
          </AppText>
        ) : null}
      </View>
      {missingValues ? <AppText variant="caption" tone="heroMuted" accessibilityRole="link" onPress={onOpenWealth}>Add current balance</AppText> : null}
    </View>
  );
}

/** Praise by savings rate (owner, 7 Nov 2026). Left out while amounts are hidden, since the band would hint at the rate. */
function savingsPraise(rate: number) {
  if (rate > 0.5) return 'great job!';
  if (rate >= 0.15) return 'keep it up!';
  return 'you can do better!';
}

/**
 * "Where it went": income at the top, then a split bar of expenses against savings. Home shows the
 * current month; Insights shows whichever single month is in view, so `periodPhrase` names it.
 * Before payday Home passes `expected` income, so the card shows how the month is tracking
 * instead of S$0 income (owner, 5 Dec 2026).
 */
export function MoneyPulseCard({ summary, monthName, periodLabel = monthName, periodPhrase = 'this month', expected = null, onViewMore }: {
  summary: MonthSummary;
  monthName: string;
  /** Shown under the title, like Category budgets ("December 2026"). */
  periodLabel?: string;
  periodPhrase?: string;
  expected?: ExpectedIncome | null;
  onViewMore?: () => void;
}) {
  const { theme } = useTheme();
  const { reportMoney: money, percent, hidden } = usePrivacy();
  const { expenses } = summary;
  const income = expected ? expected.amount : summary.income;
  const savings = expected ? income - expenses : summary.savings;
  const savingsRate = expected ? (income > 0 ? savings / income : null) : summary.savingsRate;
  const scale = Math.max(income, expenses, Math.abs(savings), 1);
  const expenseShare = Math.min(expenses / scale, 1);
  const savingsShare = Math.min(Math.max(savings, 0) / scale, 1 - expenseShare);

  let observationTitle: string | null = null;
  let observationDetail: string | null = null;
  if (expected && savings < 0) {
    observationTitle = `Expenses are above your expected income by ${money(Math.abs(savings), 0)}`;
  } else if (expected && savingsRate !== null) {
    observationTitle = `On track to save ${percent(savingsRate)} ${periodPhrase}`;
  } else if (income > 0 && savings < 0) {
    observationTitle = `Expenses exceeded income by ${money(Math.abs(savings), 0)}`;
    observationDetail = `Review the largest expenses recorded in ${monthName}.`;
  } else if (income > 0 && savingsRate !== null) {
    observationTitle = `You saved ${percent(savingsRate)} of your income ${periodPhrase}${hidden ? '.' : `, ${savingsPraise(savingsRate)}`}`;
  } else if (expenses > 0) {
    observationTitle = `${money(expenses, 0)} recorded in expenses`;
    observationDetail = `Add income for ${monthName} to see your savings rate.`;
  }

  return (
    <Card>
      <CardHeader
        title="Money Pulse"
        subtitle={periodLabel}
        action={onViewMore ? <Button label="View more" variant="text" size="compact" onPress={onViewMore} /> : undefined}
      />
      <AppText variant="caption" tone="ink2">{expected ? 'Expected income' : 'Income'}</AppText>
      <AppText variant="metric" style={styles.pulseIncome}>{money(income, 0)}</AppText>
      {expected ? (
        <AppText variant="caption" tone="ink2">{expected.date ? `Due ${formatShortDate(expected.date)}` : 'Based on last month'}</AppText>
      ) : null}
      <AppText variant="caption" tone="ink2" style={styles.pulseLabel}>Where it went</AppText>
      {/* While amounts are hidden the split is drawn as two equal neutral segments. */}
      <View style={[styles.pulseTrack, { backgroundColor: theme.surface2 }]}>
        <View style={[styles.pulseSegment, { flex: hidden ? 1 : expenseShare, backgroundColor: hidden ? theme.surface3 : theme.expense }]} />
        {/* One rounded bar; a thin line in the card colour marks where expenses end (owner, 5 Dec 2026). */}
        {hidden || (expenseShare > 0 && savingsShare > 0) ? <View style={[styles.pulseDivider, { backgroundColor: theme.surface }]} /> : null}
        <View style={[styles.pulseSegment, { flex: hidden ? 1 : savingsShare, backgroundColor: hidden ? theme.surface3 : theme.info }]} />
        <View style={{ flex: hidden ? 0 : Math.max(1 - expenseShare - savingsShare, 0) }} />
      </View>
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: theme.expense }]} />
          <AppText variant="caption" tone="ink2">Expenses</AppText>
          <AppText variant="amountSmall">{money(expenses, 0)}</AppText>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: theme.info }]} />
          <AppText variant="caption" tone="ink2">Savings</AppText>
          <AppText variant="amountSmall" tone={savings < 0 && !hidden ? 'expense' : 'ink'}>{savings < 0 && !hidden ? '-' : ''}{money(savings, 0)}</AppText>
        </View>
      </View>
      {observationTitle ? (
        <View style={[styles.observation, { backgroundColor: theme.surface2 }]}>
          <AppText variant="bodySemibold">{observationTitle}</AppText>
          {observationDetail ? <AppText variant="caption" tone="ink2">{observationDetail}</AppText> : null}
        </View>
      ) : null}
    </Card>
  );
}

export function CategoryBudgetsCard({ rows, periodLabel, onManage }: { rows: CategoryBudgetRow[]; periodLabel: string; onManage: () => void }) {
  const { theme } = useTheme();
  const { reportMoney: money, percent } = usePrivacy();
  const spent = rows.reduce((total, row) => total + row.spent, 0);
  const budget = rows.reduce((total, row) => total + row.budget, 0);
  const shown = rows.slice(0, 5);

  return (
    <Card>
      <CardHeader title="Category budgets" subtitle={periodLabel} action={<Button label="Manage" variant="text" size="compact" onPress={onManage} />} />
      {rows.length ? (
        <View style={styles.budgetList}>
          {shown.map((row) => (
            <View key={row.category.id} style={styles.budgetRow}>
              <View style={styles.budgetHeading}>
                <View style={styles.budgetName}>
                  <View style={[styles.legendDot, { backgroundColor: row.category.color }]} />
                  <AppText variant="bodySmall" numberOfLines={1} style={styles.budgetNameText}>{row.category.name}</AppText>
                </View>
                <AppText variant="amountSmall">
                  {money(row.spent, 0)} <AppText variant="caption" tone="ink2">of {money(row.budget, 0)}</AppText>
                </AppText>
              </View>
              <ProgressTrack value={row.ratio} accessibilityLabel={`${row.category.name}: ${money(row.spent)} spent of ${money(row.budget)} budget`} />
            </View>
          ))}
          <View style={[styles.budgetSummary, { borderTopColor: theme.line }]}>
            <View style={styles.budgetHeading}>
              <AppText variant="bodySemibold">All {rows.length} budgets</AppText>
              <AppText variant="amountSmall">
                {money(spent, 0)} <AppText variant="caption" tone="ink2">of {money(budget, 0)}</AppText>
              </AppText>
            </View>
            <ProgressTrack value={budget > 0 ? spent / budget : 0} color={theme.accent} />
            {budget > 0 ? (
              <AppText variant="caption" tone="ink2">
                {percent(spent / budget)} of this month’s budgets used, {money(Math.max(budget - spent, 0), 0)} left.
              </AppText>
            ) : null}
          </View>
        </View>
      ) : (
        <EmptyState title="No category budgets set yet." actionLabel="Set budgets" onAction={onManage} />
      )}
    </Card>
  );
}

export function SpendingBreakdownCard({ rows, periodLabel, onViewMore, onAdd }: { rows: SpendingBreakdownRow[]; periodLabel: string; onViewMore: () => void; onAdd: () => void }) {
  const { reportMoney: money, percent } = usePrivacy();
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  // The five largest categories and everything else grouped as Others, as on the web.
  const grouped = rows.length > 6
    ? [...rows.slice(0, 5), { category: null, name: 'Others', color: '#7A869A', amount: rows.slice(5).reduce((sum, row) => sum + row.amount, 0), share: rows.slice(5).reduce((sum, row) => sum + row.share, 0) }]
    : rows;

  return (
    <Card>
      <CardHeader title="Spending" subtitle={periodLabel} action={<Button label="View more" variant="text" size="compact" onPress={onViewMore} />} />
      {grouped.length ? (
        <View style={styles.breakdown}>
          <DonutChart data={grouped} total={total} periodLabel={periodLabel} />
          <View style={styles.legendList}>
            {grouped.map((row) => (
              <View key={row.name} style={styles.legendRow}>
                <View style={[styles.legendDot, { backgroundColor: row.color }]} />
                <AppText variant="bodySmall" numberOfLines={1} style={styles.legendName}>{row.name}</AppText>
                <AppText variant="caption" tone="ink3">{percent(row.share)}</AppText>
                <AppText variant="amountSmall">{money(row.amount, 0)}</AppText>
              </View>
            ))}
          </View>
        </View>
      ) : (
        <EmptyState title={`No spending in ${periodLabel}`} message="Add and categorise transactions to see the breakdown." actionLabel="Add transaction" onAction={onAdd} />
      )}
    </Card>
  );
}

export function RecentTransactionsCard({ transactions, onSelect, onViewAll, onAdd }: { transactions: Transaction[]; onSelect: (transaction: Transaction) => void; onViewAll: () => void; onAdd: () => void }) {
  const { getCategoryById, getAccountById } = useFireBuddy();
  return (
    <Card>
      <CardHeader title="Recent transactions" subtitle="Newest five entries" action={<Button label="View all" variant="text" size="compact" onPress={onViewAll} />} />
      {transactions.length ? (
        transactions.map((transaction, index) => (
          <TransactionRow
            key={transaction.id}
            transaction={transaction}
            category={getCategoryById(transaction.categoryId)}
            account={getAccountById(transaction.accountId)}
            onPress={onSelect}
            first={index === 0}
          />
        ))
      ) : (
        <EmptyState doudou="peek" title="No transactions yet." message="Add one to build your monthly pulse." actionLabel="Add transaction" onAction={onAdd} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  headline: {
    gap: 2,
  },
  headlineLabelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headlineEye: {
    padding: 2,
    borderRadius: radii.chip,
  },
  headlineEyePressed: {
    opacity: 0.6,
  },
  headlineMeta: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  pulseIncome: {
    marginTop: 2,
  },
  pulseLabel: {
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  pulseTrack: {
    flexDirection: 'row',
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
  },
  pulseSegment: {
    height: '100%',
  },
  pulseDivider: {
    width: 2,
    height: '100%',
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.lg,
    marginTop: spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 3,
  },
  observation: {
    marginTop: spacing.lg,
    padding: 14,
    borderRadius: radii.tile,
    gap: 4,
  },
  budgetList: {
    gap: spacing.md,
  },
  budgetRow: {
    gap: 6,
  },
  budgetHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  budgetName: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  budgetNameText: {
    flexShrink: 1,
  },
  budgetSummary: {
    marginTop: spacing.xs,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  breakdown: {
    gap: spacing.lg,
  },
  legendList: {
    gap: 6,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 26,
  },
  legendName: {
    flex: 1,
    minWidth: 0,
  },
});
