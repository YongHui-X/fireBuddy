import type { Account, LedgerFilters, Transaction, WealthPosition, WealthPositionSnapshot } from '@firebuddy/shared';

/** A transfer from a cash account to a credit card. It is never income or spending. */
export interface CardRepayment {
  id: string;
  cardAccountId: string;
  payingAccountId: string;
  amount: string;
  date: string;
  createdAt: string;
  updatedAt: string;
}

/** Older encrypted backups have no repayment slice. */
export function restoreCardRepayments(value: unknown): CardRepayment[] {
  return Array.isArray(value) ? value as CardRepayment[] : [];
}

export const CARD_POSITION_PREFIX = 'card-debt:';

/** Find the saved debt linked to a card, if the person linked one. */
export function linkedCardDebt(positions: readonly WealthPosition[], cardId: string) {
  return positions.filter((position) => !position.isArchived && position.positionKind === 'liability'
    && position.positionType === 'credit_card' && position.linkedAccountId === cardId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id))[0];
}

/** Apply dated corrections, purchases, credits and repayments in order, flooring credits at zero. */
export function cardDebtHistory(
  account: Account,
  position: WealthPosition,
  snapshots: readonly WealthPositionSnapshot[],
  transactions: readonly Transaction[],
  repayments: readonly CardRepayment[],
  today: string,
): WealthPositionSnapshot[] {
  const corrections = snapshots.filter((item) => item.wealthPositionId === position.id && item.valueDate <= today);
  // Purchases alone cannot establish the amount owed before tracking began.
  if (!corrections.length) return [];
  const events = [
    ...corrections.map((item) => ({ date: item.valueDate, stamp: item.updatedAt ?? item.createdAt, amount: Number(item.amount), correction: true })),
    ...transactions.filter((item) => item.accountId === account.id && item.date <= today)
      .map((item) => ({ date: item.date, stamp: item.createdAt, amount: Number(item.amount) * (item.transactionType === 'expense' ? 1 : -1), correction: false })),
    ...repayments.filter((item) => item.cardAccountId === account.id && item.date <= today)
      .map((item) => ({ date: item.date, stamp: item.createdAt, amount: -Number(item.amount), correction: false })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.stamp.localeCompare(b.stamp) || Number(a.correction) - Number(b.correction));
  let owed = 0;
  return events.slice(events.findIndex((event) => event.correction)).map((event, index) => {
    owed = event.correction ? Math.max(0, event.amount) : Math.max(0, Math.round((owed + event.amount) * 100) / 100);
    return {
      id: `${CARD_POSITION_PREFIX}${position.id}:${index}`,
      userId: position.userId,
      wealthPositionId: position.id,
      valueDate: event.date,
      amount: owed.toFixed(2),
      createdAt: event.stamp,
      updatedAt: `${event.stamp}:${String(index).padStart(6, '0')}`,
    };
  });
}

/** Synthetic positions keep existing cards visible without changing stored records. Archived cards stay hidden (PRD 6.4.2). */
export function cardDebtPositions(accounts: readonly Account[], positions: readonly WealthPosition[]) {
  return accounts.filter((account) => account.type === 'credit_card' && account.trackBalance !== false && !account.archivedAt && !linkedCardDebt(positions, account.id)).map((account): WealthPosition => ({
    id: `${CARD_POSITION_PREFIX}${account.id}`,
    userId: account.userId,
    name: account.name,
    positionKind: 'liability',
    positionType: 'credit_card',
    liquidityClass: 'liquid',
    restrictionType: 'none',
    includeInFi: false,
    isEmergencyFund: false,
    currency: 'SGD',
    interestRate: null,
    monthlyPayment: null,
    nextPaymentDate: null,
    originalPrincipal: null,
    linkedAccountId: account.id,
    isArchived: false,
    archivedAt: null,
    latestSnapshot: null,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  }));
}

/** Repayments appear as cash outflows only in balance calculations. */
export function repaymentCashMoves(repayments: readonly CardRepayment[]): Transaction[] {
  return repayments.map((item) => ({
    id: item.id, userId: '', categoryId: null, accountId: item.payingAccountId,
    description: 'Credit card repayment', amount: item.amount, date: item.date,
    transactionType: 'expense', tagIds: [], createdAt: item.createdAt, updatedAt: item.updatedAt,
  }));
}

/** Check a proposed transfer against the card's balance on that date. */
export function repaymentError(amount: number, owed: number): string | null {
  if (!Number.isFinite(amount) || amount < 0.01) return 'Enter a positive repayment amount.';
  if (Math.round(amount * 100) > Math.round(owed * 100)) return 'Repayment exceeds the amount owed.';
  return null;
}

/** Match a transfer by either participating account without mixing it into income or expense filters. */
export function filterCardRepayments(repayments: readonly CardRepayment[], filters: LedgerFilters, accountName: (id: string) => string) {
  if (filters.transactionType || filters.categoryId || filters.tagId) return [];
  return repayments.filter((item) => (!filters.accountId || item.cardAccountId === filters.accountId || item.payingAccountId === filters.accountId)
    && (!filters.startDate || item.date >= filters.startDate)
    && (!filters.endDate || item.date <= filters.endDate)
    && (filters.startDate || filters.endDate || !filters.monthKey || item.date.startsWith(filters.monthKey))
    && (!filters.search || `repayment transfer ${accountName(item.cardAccountId)} ${accountName(item.payingAccountId)}`.toLowerCase().includes(filters.search.toLowerCase())));
}

/** Build transfer rows in the same portable CSV columns as transactions. */
export function repaymentCsvRows(repayments: readonly CardRepayment[], accountName: (id: string) => string, currency?: string, precision = 2) {
  const cell = (value: string, numeric = false) => {
    const safe = !numeric && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return repayments.map((item) => [
    item.id, item.date, 'transfer', `Repayment to ${accountName(item.cardAccountId)}`,
    (-Number(item.amount)).toFixed(precision), '', '', accountName(item.payingAccountId),
    item.payingAccountId, '', '', item.createdAt, item.updatedAt,
    ...(currency ? [currency, '', '', ''] : []),
  ].map((value, index) => cell(value, index === 4)).join(','));
}
