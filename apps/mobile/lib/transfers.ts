import { isAccountBalancePosition, type Account, type LedgerFilters, type Transaction, type WealthPosition } from '@firebuddy/shared';

/**
 * Money moved between two cash or bank accounts, or to and from a Wealth item such as an
 * investment, CPF or a loan (PRD 6.4.2; owner, 29 Nov 2026). It changes both balances and is
 * never income or spending, so the ledger maths, Insights and budgets never see it. A side that is
 * a Wealth item has an empty account id and sets its position id instead.
 */
export interface AccountTransfer {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  fromPositionId?: string | null;
  toPositionId?: string | null;
  amount: string;
  date: string;
  createdAt: string;
  updatedAt: string;
}

/** Older stores and backups have no transfer slice. */
export function restoreAccountTransfers(value: unknown): AccountTransfer[] {
  return Array.isArray(value) ? value as AccountTransfer[] : [];
}

/** Accounts money can move between: cash and bank, not archived. */
export function transferAccounts(accounts: readonly Account[]) {
  return accounts.filter((item) => (item.type === 'cash' || item.type === 'bank') && !item.archivedAt);
}

/** One side of a transfer as a single choice key: `account:<id>` or `position:<id>`. */
export type TransferEnd = `account:${string}` | `position:${string}`;

/** The account or Wealth item id on one side, for names and filters. */
export function transferSideId(transfer: AccountTransfer, side: 'from' | 'to') {
  return side === 'from' ? transfer.fromPositionId || transfer.fromAccountId : transfer.toPositionId || transfer.toAccountId;
}

/** Split a choice key into the stored fields of one side. */
export function transferEndFields(end: string): { accountId: string; positionId: string | null } {
  if (end.startsWith('position:')) return { accountId: '', positionId: end.slice('position:'.length) };
  return { accountId: end.startsWith('account:') ? end.slice('account:'.length) : end, positionId: null };
}

export interface TransferChoice {
  key: TransferEnd;
  name: string;
  /** Shown under the name in the picker: Account, Debt, or the item's type. */
  detail: string;
}

/**
 * Everything money can move between: cash and bank accounts, and each active Wealth item that
 * does not follow an account. A card is left out: paying it is a card repayment.
 */
export function transferChoices(accounts: readonly Account[], positions: readonly WealthPosition[], typeName: (position: WealthPosition) => string): TransferChoice[] {
  return [
    ...transferAccounts(accounts).map((item): TransferChoice => ({ key: `account:${item.id}`, name: item.name, detail: 'Account' })),
    ...positions
      .filter((item) => !item.isArchived && !item.linkedAccountId && !isAccountBalancePosition(item) && item.positionType !== 'credit_card')
      .map((item): TransferChoice => ({ key: `position:${item.id}`, name: item.name, detail: item.positionKind === 'liability' ? `Debt · ${typeName(item)}` : typeName(item) })),
  ];
}

/** Each transfer as an outflow from one account and an inflow to the other, for balance maths only. Wealth item sides are left to `withTransferredValues`. */
export function transferCashMoves(transfers: readonly AccountTransfer[]): Transaction[] {
  return transfers.flatMap((item) => [
    {
      id: `${item.id}:out`, userId: '', categoryId: null, accountId: item.fromAccountId,
      description: 'Transfer', amount: item.amount, date: item.date,
      transactionType: 'expense' as const, tagIds: [], createdAt: item.createdAt, updatedAt: item.updatedAt,
    },
    {
      id: `${item.id}:in`, userId: '', categoryId: null, accountId: item.toAccountId,
      description: 'Transfer', amount: item.amount, date: item.date,
      transactionType: 'income' as const, tagIds: [], createdAt: item.createdAt, updatedAt: item.updatedAt,
    },
  ].filter((move) => move.accountId));
}

/** Why a transfer cannot be saved, or null when it can. */
export function transferError(fromAccountId: string, toAccountId: string, amount: number, date: string, today: string): string | null {
  if (!fromAccountId || !toAccountId) return 'Choose where from and where to.';
  if (fromAccountId === toAccountId) return 'Choose two different places.';
  if (!Number.isFinite(amount) || amount < 0.01) return 'Enter an amount above zero.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return 'Choose a date up to today.';
  return null;
}

/** Match a transfer by either account, kept out of income, expense, category and tag filters. */
export function filterAccountTransfers(transfers: readonly AccountTransfer[], filters: LedgerFilters, accountName: (id: string) => string) {
  if (filters.transactionType || filters.categoryId || filters.tagId) return [];
  return transfers.filter((item) => (!filters.accountId || item.fromAccountId === filters.accountId || item.toAccountId === filters.accountId)
    && (!filters.startDate || item.date >= filters.startDate)
    && (!filters.endDate || item.date <= filters.endDate)
    && (filters.startDate || filters.endDate || !filters.monthKey || item.date.startsWith(filters.monthKey))
    && (!filters.search || `transfer ${accountName(transferSideId(item, 'from'))} ${accountName(transferSideId(item, 'to'))}`.toLowerCase().includes(filters.search.toLowerCase())));
}

/** Transfer rows in the same CSV columns as transactions, with type `transfer`. */
export function transferCsvRows(transfers: readonly AccountTransfer[], accountName: (id: string) => string, currency?: string, precision = 2) {
  const cell = (value: string, numeric = false) => {
    const safe = !numeric && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return transfers.map((item) => [
    item.id, item.date, 'transfer', `Transfer to ${accountName(transferSideId(item, 'to'))}`,
    (-Number(item.amount)).toFixed(precision), '', '', accountName(transferSideId(item, 'from')),
    transferSideId(item, 'from'), '', '', item.createdAt, item.updatedAt,
    ...(currency ? [currency, '', '', ''] : []),
  ].map((value, index) => cell(value, index === 4)).join(','));
}
