import { CATEGORY_CHART_PALETTE } from '@firebuddy/shared';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/tokens';
import { usePrivacy } from '@/lib/privacy';
import { useTheme } from '@/lib/theme';
import type { AssetGroup } from '@/lib/wealth-display';

import { AppText } from '../ui/Text';

/** Fixed per group, so a colour always means the same kind of asset (lively, owner 31 Oct 2026). */
const GROUP_COLOR: Record<AssetGroup, string> = {
  cash: CATEGORY_CHART_PALETTE[1],
  investment: CATEGORY_CHART_PALETTE[6],
  cpf: CATEGORY_CHART_PALETTE[3],
  property: CATEGORY_CHART_PALETTE[0],
  other: '#7a869a',
};

export function assetGroupLabel(group: AssetGroup, isSingapore: boolean) {
  switch (group) {
    case 'cash': return 'Cash';
    case 'investment': return 'Investments';
    case 'cpf': return isSingapore ? 'CPF' : 'Retirement';
    case 'property': return 'Property';
    default: return 'Other';
  }
}

/**
 * One hero figure: label (with an optional (i) beside it) on the left, amount on the right. Every
 * row has the same minimum height, so labels and amounts line up whether or not a row has an (i).
 * A long label wraps with its (i); the amount stays on the right.
 */
export function HeroRow({ label, info, amount, strong = false, dot }: { label: string; info?: ReactNode; amount: string; strong?: boolean; dot?: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLabel}>
        {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
        <AppText variant={strong ? 'label' : 'caption'} tone={strong ? 'hero' : 'heroMuted'} style={styles.rowLabelText}>{label}</AppText>
        {info}
      </View>
      <AppText variant={strong ? 'amount' : 'amountSmall'} tone="hero" align="right" numberOfLines={1}>{amount}</AppText>
    </View>
  );
}

/**
 * Total assets split by type: a segmented bar, then a legend row per type with its amount. While
 * amounts are hidden the bar draws equal neutral segments, like Home's Money Pulse, so the split
 * reveals nothing.
 */
export function AssetBreakdown({ groups, isSingapore }: { groups: readonly { group: AssetGroup; amount: number }[]; isSingapore: boolean }) {
  const { theme } = useTheme();
  const { hidden, reportMoney } = usePrivacy();
  if (!groups.length) return null;
  return (
    <View style={styles.breakdown}>
      <View style={styles.bar} accessibilityRole="image" accessibilityLabel={`Assets by type: ${groups.map((item) => assetGroupLabel(item.group, isSingapore)).join(', ')}`}>
        {groups.map((item) => (
          <View key={item.group} style={[styles.segment, { flex: hidden ? 1 : item.amount, backgroundColor: hidden ? theme.heroChipBg : GROUP_COLOR[item.group] }]} />
        ))}
      </View>
      {groups.map((item) => (
        <HeroRow key={item.group} dot={GROUP_COLOR[item.group]} label={assetGroupLabel(item.group, isSingapore)} amount={reportMoney(item.amount, 0)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    // Fits an (i) button, so rows with and without one are the same height.
    minHeight: 28,
  },
  rowLabel: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  rowLabelText: {
    flexShrink: 1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  breakdown: {
    gap: 2,
  },
  // A 2px gap between segments keeps neighbours apart (dataviz spacer rule).
  bar: {
    flexDirection: 'row',
    height: 8,
    gap: 2,
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
  segment: {
    height: '100%',
  },
});
