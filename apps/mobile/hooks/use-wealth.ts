import {
  cpfSalaryAdditions,
  debtRepaidShare,
  describeDebtGoal,
  describeDebtPayoff,
  getDeviceDateKey,
  recentWealthHistory,
  wealthPositionTags,
  type CpfSalaryAddition,
  type WealthPosition,
} from '@firebuddy/shared';
import { useMemo } from 'react';

import { useFireBuddy } from '../lib/fire-buddy-store';
import { usePrivacy } from '../lib/privacy';
import { cashWalletIds, isEstimatedBalance, selectMobileWealth } from '../lib/wealth-display';

/** Everything a position row needs, derived once per store change. */
export interface PositionView {
  position: WealthPosition;
  isLiability: boolean;
  /** Name of the account this balance follows, or null when it is entered by hand. */
  linkedAccountName: string | null;
  /** Latest recorded value, or null when none is dated yet. */
  balance: number | null;
  valueDate: string | null;
  /** The balance is worked out from the account's transactions, from zero. */
  estimated: boolean;
  tags: string[];
  payoff: ReturnType<typeof describeDebtPayoff> | null;
  repaid: number | null;
  /** The "pay it off by" line when the debt has a goal month. */
  goal: ReturnType<typeof describeDebtGoal>;
  /** Total of the contributions recorded for this holding (money put in), 0 when none. */
  contributed: number;
  /** CPF from salary added since the latest entered balance (PRD 6.4.2), or null. */
  cpfFromSalary: CpfSalaryAddition | null;
}

/** Memoised balance sheet over the store's positions and snapshots so screens stay presentational. */
export function useWealth() {
  // Balances read the linked values; the history list shows only balances the user entered.
  const { positions, balancePositions, snapshots, balanceSnapshots, contributions, accounts, retirementPlan } = useFireBuddy();
  // The payoff line's interest figure follows the user's currency and the hide-amounts switch.
  const { money } = usePrivacy();
  const today = getDeviceDateKey();

  return useMemo(() => {
    const cashWallets = cashWalletIds(accounts);
    const summary = selectMobileWealth(balancePositions, balanceSnapshots, today, cashWallets);
    const [year, month] = today.split('-').map(Number);
    const priorMonthEnd = getDeviceDateKey(new Date(year, month - 1, 0));
    const prior = selectMobileWealth(balancePositions, balanceSnapshots, priorMonthEnd, cashWallets);
    // Only compare like with like: a change needs every active position valued at both dates.
    const monthlyChange = summary.completeness === 'complete' && prior.completeness === 'complete' && prior.active.length === summary.active.length
      ? summary.netWorth - prior.netWorth
      : null;

    const contributed = new Map<string, number>();
    for (const item of contributions) contributed.set(item.wealthPositionId, (contributed.get(item.wealthPositionId) ?? 0) + (Number(item.amount) || 0));

    const cpfSalary = cpfSalaryAdditions(balancePositions, balanceSnapshots, retirementPlan, today);
    const view = (position: WealthPosition): PositionView => {
      const latest = summary.latest.get(position.id);
      const balance = latest ? Number(latest.amount) : null;
      const isLiability = position.positionKind === 'liability';
      return {
        position,
        isLiability,
        linkedAccountName: position.linkedAccountId ? accounts.find((account) => account.id === position.linkedAccountId)?.name ?? null : null,
        balance,
        valueDate: latest?.valueDate ?? null,
        estimated: isEstimatedBalance(latest),
        // On the phone a cash row tied to an account reads as an Account (PRD 6.4.1, 5b).
        tags: position.linkedAccountId ? ['Account', ...wealthPositionTags(position).slice(1)] : wealthPositionTags(position),
        payoff: isLiability ? describeDebtPayoff(position, balance, today, (value) => money(value, 0)) : null,
        repaid: isLiability ? debtRepaidShare(position, balance) : null,
        goal: isLiability ? describeDebtGoal(position, balance, today, (value) => money(value, 0)) : null,
        contributed: contributed.get(position.id) ?? 0,
        cpfFromSalary: cpfSalary.get(position.id) ?? null,
      };
    };

    return {
      ...summary,
      today,
      monthlyChange,
      assetRows: summary.assets.map(view),
      liabilityRows: summary.liabilities.map(view),
      history: recentWealthHistory(snapshots, contributions, 10, positions, accounts),
      // An "added" line names the account itself.
      positionName: (id: string) => positions.find((item) => item.id === id)?.name ?? accounts.find((item) => item.id === id)?.name ?? 'Archived position',
    };
  }, [positions, balancePositions, snapshots, balanceSnapshots, contributions, accounts, retirementPlan, today, money]);
}
