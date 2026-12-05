import { StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/tokens';
import type { IncomeOutlook } from '@/lib/salary-plan';
import { usePrivacy } from '@/lib/privacy';
import { useTheme } from '@/lib/theme';

import { Card, CardHeader } from '../ui/Card';
import { AppText } from '../ui/Text';
import { IncomeChart } from './IncomeChart';

interface IncomeOutlookCardProps {
  outlook: IncomeOutlook;
  /** The year of the goal date: retiring, or going part-time for Barista. */
  year: string;
  isSingapore: boolean;
  /** Edit plan's preview: no investing share. */
  compact?: boolean;
}

/**
 * A chart of monthly pay from now to when work stops (ages and years on the chart), each end's
 * title then amount under it, then plain rows: the income ceiling, pay after CPF, the year with
 * bonus and the share invested. Presentation only; `incomeOutlook` in `lib/salary-plan.ts` does the maths.
 */
export function IncomeOutlookCard({ outlook, year, isSingapore, compact = false }: IncomeOutlookCardProps) {
  const { theme } = useTheme();
  const { reportMoney: money, percent } = usePrivacy();
  const { now, atFire, investShare, raisesStop, growing } = outlook;
  const info = 'Actual $ is your payslip in that year. Today’s $ is what it would buy now. Your pay does not change your FIRE date.';
  const rows = [
    ...(raisesStop ? [{ key: 'ceiling', label: `Predicted income ceiling at age ${raisesStop.age} (${raisesStop.month.slice(0, 4)})`, value: `${money(raisesStop.value, 0)} a month` }] : []),
    ...(isSingapore ? [{ key: 'net', label: 'Pay after CPF now', value: `${money(now.takeHome, 0)} a month` }] : []),
    { key: 'yearly', label: now.bonusMonths > 0 ? 'Yearly income now, with bonus' : 'Yearly income now', value: money(now.yearly, 0) },
    ...(!compact && investShare !== null ? [{ key: 'invest', label: isSingapore ? 'Share of pay after CPF you invest' : 'Share of pay you invest', value: percent(investShare) }] : []),
  ];
  const chartLabel = `Monthly pay, ${money(now.gross, 0)} now and ${money(atFire.actual, 0)} in ${year}`;

  const body = (
    <>
      {outlook.series.length > 1 ? (
        <View style={styles.chart}>
          <IncomeChart series={outlook.series} startAge={now.age} endAge={atFire.age} ceiling={raisesStop} accessibilityLabel={chartLabel} />
        </View>
      ) : null}
      {/* Under the chart's two ends, title first: now on the left, the last working year on the right. */}
      <View style={styles.ends}>
        <View style={styles.end}>
          <AppText variant="overline" tone="ink2">Now</AppText>
          <AppText variant="metric" numberOfLines={1} adjustsFontSizeToFit>{money(now.gross, 0)}</AppText>
        </View>
        <View style={[styles.end, styles.endRight]}>
          <AppText variant="overline" tone="ink2" align="right">{`In ${year}`}</AppText>
          <AppText variant="metric" align="right" numberOfLines={1} adjustsFontSizeToFit>{money(atFire.actual, 0)}</AppText>
          <AppText variant="caption" tone="ink2" align="right">{`${money(atFire.today, 0)} in today’s $`}</AppText>
        </View>
      </View>
      {!growing ? (
        <AppText variant="caption" tone="ink2" style={styles.note}>Pay stays at today’s level until you stop working.</AppText>
      ) : null}
      <View style={[styles.rows, { borderTopColor: theme.line }]}>
        {rows.map((row) => (
          <View key={row.key} style={styles.row}>
            <AppText variant="caption" tone="ink2" style={styles.rowLabel}>{row.label}</AppText>
            <AppText variant="amountSmall" align="right">{row.value}</AppText>
          </View>
        ))}
      </View>
    </>
  );

  // In Edit plan it sits inside the pay card, so it brings its own title but no second card frame.
  if (compact) {
    return (
      <View style={styles.compact}>
        <CardHeader title="Income outlook" subtitle={isSingapore ? 'Monthly pay before CPF' : 'Monthly pay before deductions'} info={info} />
        {body}
      </View>
    );
  }
  return (
    <Card>
      <CardHeader title="Income outlook" subtitle={isSingapore ? 'Monthly pay before CPF' : 'Monthly pay before deductions'} info={info} />
      {body}
    </Card>
  );
}

const styles = StyleSheet.create({
  compact: {
    gap: spacing.xs,
  },
  chart: {
    marginTop: spacing.sm,
  },
  // Now on the left, the last working year on the right; on a narrow phone the right one wraps under.
  ends: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: spacing.md,
    rowGap: spacing.sm,
    marginTop: spacing.xs,
  },
  end: {
    flexGrow: 1,
    flexBasis: 120,
    gap: 2,
  },
  endRight: {
    alignItems: 'flex-end',
  },
  note: {
    marginTop: spacing.sm,
  },
  rows: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm,
  },
  // Label and figure share a line while they fit; a long label wraps, and the figure drops under it.
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.sm,
    rowGap: 2,
  },
  // Never shrinks below its basis, so on a narrow phone every row stacks the same way.
  rowLabel: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: 180,
    maxWidth: '100%',
  },
});
