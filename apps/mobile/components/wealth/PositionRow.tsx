import { formatMonthLabel, formatShortDate } from '@firebuddy/shared';
import { EllipsisVertical } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { radii, spacing } from '@/constants/tokens';
import type { PositionView } from '@/hooks/use-wealth';
import { useTheme } from '@/lib/theme';
import { usePrivacy } from '@/lib/privacy';

import { IconButton } from '../ui/IconButton';
import { PressOverlay } from '../ui/PressOverlay';
import { ProgressTrack } from '../ui/ProgressTrack';
import { AppText } from '../ui/Text';
import { positionIcon } from './position-icons';

export interface PositionRowProps {
  row: PositionView;
  first?: boolean;
  onPress: () => void;
  /** Opens the row's ⋯ menu (owner, 28 Nov 2026). */
  onMore?: () => void;
}

/**
 * One asset or debt: a type icon, name and value, then for debts one fact per line (monthly payment,
 * payoff month, interest still to pay, the goal, progress) so nothing runs together. Assets show
 * short classification tags so the Total assets list stays easy to scan.
 */
export function PositionRow({ row, first, onPress, onMore }: PositionRowProps) {
  const { theme } = useTheme();
  const { money, signedMoney, percent } = usePrivacy();
  const { position, isLiability, linkedAccountName, balance, payoff, repaid, goal, tags, estimated } = row;
  // A row tied to an account shows the account's live name, so renaming it anywhere renames the row.
  const displayName = linkedAccountName ?? position.name;
  const Icon = positionIcon(position.positionType, position.positionKind);
  // Debt rows show the positive amount owed; an overspent asset keeps its own minus sign.
  const valueText = balance === null ? 'Balance needed' : isLiability ? money(balance, 0) : signedMoney(balance, 0);

  // The ⋯ sits beside the row's button, never inside it, so there is no button within a button.
  return (
    <View style={[styles.outer, !first ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line } : null]}>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${displayName}, ${valueText}. Edit`}
      onPress={onPress}
      style={[styles.row, onMore ? styles.rowWithMore : null]}
    >
      {({ pressed }) => (
        <>
          <PressOverlay pressed={pressed} />
          <View style={[styles.iconTile, { backgroundColor: isLiability ? theme.expenseSoft : theme.accentSoft }]}>
            <Icon size={19} color={isLiability ? theme.expense : theme.accentText} strokeWidth={1.9} />
          </View>
          <View style={styles.copy}>
            <View style={styles.titleRow}>
              <AppText variant="bodySemibold" numberOfLines={1} style={styles.name}>{displayName}</AppText>
              <AppText variant="amount" tone={isLiability ? 'expense' : 'ink'}>{valueText}</AppText>
            </View>
            {estimated ? <AppText variant="caption" tone="ink2">Estimated from transactions</AppText> : null}
            {!isLiability && tags.length > 0 ? <AppText variant="caption" tone="ink3">{tags.map(shortAssetTag).join(' · ')}</AppText> : null}
            {/* A caption, not an (i): the row is already a button (owner, 25 Nov 2026). */}
            {row.cpfFromSalary ? <AppText variant="caption" tone="ink2">{`Includes ${money(row.cpfFromSalary.amount, 0)} from salary since ${formatShortDate(row.cpfFromSalary.since)}`}</AppText> : null}
            {!isLiability && row.contributed > 0 ? <AppText variant="caption" tone="ink2">{`Put in ${money(row.contributed, 0)}`}</AppText> : null}
            {isLiability && position.monthlyPayment ? <AppText variant="caption" tone="ink2">{`${money(Number(position.monthlyPayment), 0)} a month`}</AppText> : null}
            {payoff?.payoffMonth ? (
              <AppText variant="caption" tone="ink">{`Paid off by ${formatMonthLabel(payoff.payoffMonth)}`}</AppText>
            ) : null}
            {payoff ? <AppText variant="caption" tone={payoff.warning ? 'warning' : 'ink2'}>{payoff.text}</AppText> : null}
            {goal ? <AppText variant="caption" tone={goal.onTrack ? 'income' : 'ink2'}>{goal.text}</AppText> : null}
            {repaid !== null ? (
              <View style={styles.progress}>
                <ProgressTrack value={repaid} color={theme.accent} height={6} style={styles.track} accessibilityLabel={`${percent(repaid)} repaid`} />
                <AppText variant="caption" tone="ink3">{percent(repaid)} repaid</AppText>
              </View>
            ) : null}
          </View>
        </>
      )}
    </Pressable>
    {onMore ? <IconButton icon={EllipsisVertical} size="compact" iconSize={18} accessibilityLabel={`More for ${displayName}`} onPress={onMore} style={styles.more} /> : null}
    </View>
  );
}

/** Keep Wealth's existing classification facts readable in the compact asset list. */
function shortAssetTag(tag: string) {
  if (tag === 'Emergency fund') return 'EF';
  if (tag === 'Counts toward FI') return 'FI';
  if (tag === 'Retirement account') return 'Retirement';
  if (tag === 'Locked until retirement' || tag === 'Locked in CPF') return 'Locked';
  if (tag.startsWith('Available from age ')) return tag.replace('Available from age ', 'Age ');
  return tag;
}

const styles = StyleSheet.create({
  outer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  rowWithMore: {
    paddingRight: 0,
  },
  more: {
    marginTop: spacing.md - 2,
    marginRight: spacing.sm,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  iconTile: {
    width: 36,
    height: 36,
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  titleRow: {
    alignItems: 'flex-start',
    gap: 2,
  },
  name: {
    width: '100%',
  },
  progress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: 2,
  },
  track: {
    flex: 1,
  },
});
