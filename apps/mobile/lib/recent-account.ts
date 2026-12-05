import type { Account, Transaction } from '@firebuddy/shared';

/** Put credit cards first in the transaction picker while retaining each group's saved order. */
export function transactionPickerAccounts<T extends Pick<Account, 'type'>>(accounts: readonly T[]): T[] {
  return [
    ...accounts.filter((account) => account.type === 'credit_card'),
    ...accounts.filter((account) => account.type !== 'credit_card'),
  ];
}

/** Pick the account in the most recently saved manual transaction, then the account default. */
export function recentAccountId(
  accounts: readonly Pick<Account, 'id' | 'isDefault'>[],
  transactions: readonly Pick<Transaction, 'accountId' | 'createdAt' | 'updatedAt' | 'recurringId'>[],
): string {
  const available = new Set(accounts.map((account) => account.id));
  const recent = transactions
    .filter((transaction) => !transaction.recurringId && available.has(transaction.accountId))
    .reduce<(typeof transactions)[number] | null>((latest, transaction) => {
      if (!latest) return transaction;
      return (transaction.updatedAt || transaction.createdAt) > (latest.updatedAt || latest.createdAt) ? transaction : latest;
    }, null);
  return recent?.accountId ?? accounts.find((account) => account.isDefault)?.id ?? accounts[0]?.id ?? '';
}
