import { checkAccountDeletion, type Account } from '@firebuddy/shared';
import { useCallback, useMemo } from 'react';

import { useFireBuddy } from '@/lib/fire-buddy-store';

/** Transaction counts per account and whether an account may be deleted. */
export function useAccountUsage() {
  const { accounts, transactions, cardRepayments, accountTransfers, recurringRules, positions } = useFireBuddy();
  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const transaction of transactions) counts.set(transaction.accountId, (counts.get(transaction.accountId) ?? 0) + 1);
    for (const repayment of cardRepayments) {
      counts.set(repayment.cardAccountId, (counts.get(repayment.cardAccountId) ?? 0) + 1);
      counts.set(repayment.payingAccountId, (counts.get(repayment.payingAccountId) ?? 0) + 1);
    }
    for (const transfer of accountTransfers) {
      counts.set(transfer.fromAccountId, (counts.get(transfer.fromAccountId) ?? 0) + 1);
      counts.set(transfer.toAccountId, (counts.get(transfer.toAccountId) ?? 0) + 1);
    }
    return counts;
  }, [transactions, cardRepayments, accountTransfers]);

  /** Why an account cannot be deleted, or null when it can. Uses the same shared rule as the store, so the sheet never offers a delete the store refuses. */
  const deleteBlockedReason = useCallback((account: Account | null | undefined) => {
    if (!account) return null;
    const check = checkAccountDeletion(accounts, transactions, account.id, recurringRules.map((rule) => rule.template.accountId));
    return check.ok ? null : check.reason;
  }, [accounts, transactions, recurringRules]);

  /**
   * Every reason an account cannot be deleted from Accounts or Wealth, or null: a live card is
   * closed from Wealth, and repayments, transfers and a linked card debt must go first.
   */
  const accountDeleteBlock = useCallback((account: Account | null | undefined) => {
    if (!account) return null;
    if (account.type === 'credit_card' && !account.archivedAt) return 'Open this card in Wealth to archive or delete it.';
    if (cardRepayments.some((item) => item.cardAccountId === account.id || item.payingAccountId === account.id)) return 'Delete its repayments first.';
    if (accountTransfers.some((item) => item.fromAccountId === account.id || item.toAccountId === account.id)) return 'Delete its transfers first.';
    if (positions.some((item) => !item.isArchived && item.positionType === 'credit_card' && item.linkedAccountId === account.id)) return 'Unlink its card debt in Wealth first.';
    return deleteBlockedReason(account);
  }, [cardRepayments, accountTransfers, positions, deleteBlockedReason]);

  return { usage, deleteBlockedReason, accountDeleteBlock };
}
