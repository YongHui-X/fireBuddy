import {
  countActiveFilters,
  expectedMonthIncome,
  filterTransactions,
  getCategoryBudgetRows,
  getDeviceDateKey,
  getDeviceMonthKey,
  getMonthSummary,
  getPeriodSummary,
  getSpendingBreakdown,
  getTransactionMonthOptions,
  sortTransactionsNewestFirst,
  type LedgerFilters,
} from '@firebuddy/shared';
import { useMemo } from 'react';

import { useFireBuddy } from '@/lib/fire-buddy-store';
import { filterCardRepayments, type CardRepayment } from '@/lib/card-debt';
import { filterAccountTransfers, type AccountTransfer } from '@/lib/transfers';

export type LedgerRepayment = CardRepayment & { kind: 'repayment' };
export type LedgerTransfer = AccountTransfer & { kind: 'transfer' };
export type LedgerEntry = import('@firebuddy/shared').Transaction | LedgerRepayment | LedgerTransfer;
export function isRepayment(item: LedgerEntry): item is LedgerRepayment { return 'kind' in item && item.kind === 'repayment'; }
export function isTransfer(item: LedgerEntry): item is LedgerTransfer { return 'kind' in item && item.kind === 'transfer'; }

/** Memoised wrappers over the shared ledger maths so screens stay presentational. */

export function useCurrentMonth() {
  return useMemo(() => getDeviceMonthKey(), []);
}

export function useMonthSummary(monthKey: string) {
  const { transactions } = useFireBuddy();
  return useMemo(() => getMonthSummary(transactions, monthKey), [transactions, monthKey]);
}

/** Income still expected this month before any is recorded, for Home's Money Pulse (5 Dec 2026). */
export function useExpectedIncome(monthKey: string) {
  const { transactions, recurringRules } = useFireBuddy();
  return useMemo(() => expectedMonthIncome(transactions, recurringRules, monthKey, getDeviceDateKey()), [transactions, recurringRules, monthKey]);
}

/** Income, expenses and savings rate between inclusive YYYY-MM-DD dates (Insights' year). */
export function usePeriodSummary(startDate: string, endDate: string) {
  const { transactions } = useFireBuddy();
  return useMemo(() => getPeriodSummary(transactions, startDate, endDate), [transactions, startDate, endDate]);
}

export function useCategoryBudgets(monthKey: string) {
  const { transactions, categories } = useFireBuddy();
  return useMemo(() => getCategoryBudgetRows(transactions, categories, monthKey), [transactions, categories, monthKey]);
}

export function useSpendingBreakdown(monthKey: string) {
  const { transactions, categories } = useFireBuddy();
  return useMemo(() => getSpendingBreakdown(transactions, categories, monthKey), [transactions, categories, monthKey]);
}

export function useRecentTransactions(limit = 5) {
  const { transactions } = useFireBuddy();
  return useMemo(() => sortTransactionsNewestFirst(transactions).slice(0, limit), [transactions, limit]);
}

export function useTransactionMonths() {
  const { transactions, cardRepayments, accountTransfers } = useFireBuddy();
  const latest = useCurrentMonth();
  return useMemo(() => [...new Set([...getTransactionMonthOptions(transactions, latest), ...cardRepayments.map((item) => item.date.slice(0, 7)), ...accountTransfers.map((item) => item.date.slice(0, 7))])].sort().reverse(), [transactions, cardRepayments, accountTransfers, latest]);
}

export function useFilteredLedger(filters: LedgerFilters) {
  const { transactions, cardRepayments, accountTransfers, positions, getCategoryById, getAccountById } = useFireBuddy();
  return useMemo(() => {
    const transactionRows = filterTransactions(transactions, filters, {
      categoryName: (id) => getCategoryById(id)?.name,
      accountName: (id) => getAccountById(id)?.name,
    });
    const transfers: LedgerRepayment[] = filterCardRepayments(cardRepayments, filters, (id) => getAccountById(id)?.name ?? '')
      .map((item) => ({ ...item, kind: 'repayment' as const }));
    // A transfer side may be a Wealth item (owner, 29 Nov 2026), so look up both.
    const moves: LedgerTransfer[] = filterAccountTransfers(accountTransfers, filters, (id) => getAccountById(id)?.name ?? positions.find((item) => item.id === id)?.name ?? '')
      .map((item) => ({ ...item, kind: 'transfer' as const }));
    const rows: LedgerEntry[] = [...transactionRows, ...transfers, ...moves].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    const sections: { dateKey: string; data: LedgerEntry[] }[] = [];
    for (const item of rows) {
      if (sections.at(-1)?.dateKey !== item.date) sections.push({ dateKey: item.date, data: [] });
      sections.at(-1)!.data.push(item);
    }
    const income = transactionRows.filter((row) => row.transactionType === 'income').reduce((total, row) => total + Math.abs(Number(row.amount)), 0);
    const expenses = transactionRows.filter((row) => row.transactionType === 'expense').reduce((total, row) => total + Math.abs(Number(row.amount)), 0);
    return { rows, sections, income, expenses, activeFilterCount: countActiveFilters(filters) };
  }, [transactions, cardRepayments, accountTransfers, positions, filters, getCategoryById, getAccountById]);
}
