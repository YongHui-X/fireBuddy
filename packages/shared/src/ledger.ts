import type { Account, Category, Transaction, TransactionType } from './types';
import { isValidDateKey, occurrenceDate, type RecurringRule } from './recurring';

/** Positive for income, negative for expenses. */
export function signedAmount(transaction: Pick<Transaction, 'amount' | 'transactionType'>) {
  const magnitude = Math.abs(Number(transaction.amount)) || 0;
  return transaction.transactionType === 'income' ? magnitude : -magnitude;
}

export function transactionMagnitude(transaction: Pick<Transaction, 'amount'>) {
  return Math.abs(Number(transaction.amount)) || 0;
}

export function sortTransactionsNewestFirst<T extends Pick<Transaction, 'date' | 'id'>>(items: readonly T[]): T[] {
  return [...items].sort((left, right) => {
    const dateOrder = right.date.localeCompare(left.date);
    return dateOrder !== 0 ? dateOrder : right.id.localeCompare(left.id);
  });
}

export function isInMonth(transaction: Pick<Transaction, 'date'>, monthKey: string) {
  return transaction.date.startsWith(monthKey);
}

export interface MonthSummary {
  income: number;
  expenses: number;
  savings: number;
  /** Fraction of income kept, or null when there is no recorded income. */
  savingsRate: number | null;
  transactionCount: number;
}

/** Income, spending and savings for one YYYY-MM month, following the web Money Pulse formula. */
export function getMonthSummary(items: readonly Transaction[], monthKey: string): MonthSummary {
  return summarise(items, (transaction) => isInMonth(transaction, monthKey));
}

/** The same summary for inclusive YYYY-MM-DD bounds, such as Insights' year so far. */
export function getPeriodSummary(items: readonly Transaction[], startDate: string, endDate: string): MonthSummary {
  return summarise(items, (transaction) => transaction.date.slice(0, 10) >= startDate && transaction.date.slice(0, 10) <= endDate);
}

function summarise(items: readonly Transaction[], include: (transaction: Transaction) => boolean): MonthSummary {
  let income = 0;
  let expenses = 0;
  let transactionCount = 0;

  for (const transaction of items) {
    if (!include(transaction)) continue;
    transactionCount += 1;
    const magnitude = transactionMagnitude(transaction);
    if (transaction.transactionType === 'income') {
      income += magnitude;
    } else {
      expenses += magnitude;
    }
  }

  const savings = income - expenses;
  return {
    income,
    expenses,
    savings,
    savingsRate: income > 0 ? savings / income : null,
    transactionCount,
  };
}

/** Total expense spend for one category in one month. */
export function getMonthlySpend(items: readonly Transaction[], categoryId: string, monthKey: string) {
  return items.reduce((total, transaction) => {
    if (transaction.transactionType !== 'expense' || transaction.categoryId !== categoryId || !isInMonth(transaction, monthKey)) {
      return total;
    }
    return total + transactionMagnitude(transaction);
  }, 0);
}

export interface CategoryBudgetRow {
  category: Category;
  spent: number;
  budget: number;
  /** spent / budget, uncapped; 0 when there is no budget. */
  ratio: number;
}

/** Expense categories that carry a monthly budget, with the month's spend against each. */
export function getCategoryBudgetRows(items: readonly Transaction[], categories: readonly Category[], monthKey: string): CategoryBudgetRow[] {
  return categories
    .filter((category) => category.categoryType === 'expense' && Number(category.monthlyBudget) > 0)
    .map((category) => {
      const budget = Number(category.monthlyBudget);
      const spent = getMonthlySpend(items, category.id, monthKey);
      return { category, spent, budget, ratio: budget > 0 ? spent / budget : 0 };
    });
}

export interface SpendingBreakdownRow {
  category: Category | null;
  name: string;
  color: string;
  amount: number;
  /** Fraction of the month's total expenses. */
  share: number;
}

/** Expenses per category across the given rows, largest first. Uncategorised spend lands in a synthetic row. */
export function summariseSpendingByCategory(
  items: readonly Transaction[],
  categories: readonly Category[],
  fallbackColor = '#7A869A',
): SpendingBreakdownRow[] {
  const totals = new Map<string, number>();
  let total = 0;

  for (const transaction of items) {
    if (transaction.transactionType !== 'expense') continue;
    const key = transaction.categoryId ?? '';
    const magnitude = transactionMagnitude(transaction);
    totals.set(key, (totals.get(key) ?? 0) + magnitude);
    total += magnitude;
  }

  return [...totals.entries()]
    .map(([categoryId, amount]) => {
      const category = categories.find((item) => item.id === categoryId) ?? null;
      return {
        category,
        name: category?.name ?? 'Uncategorised',
        color: category?.color ?? fallbackColor,
        amount,
        share: total > 0 ? amount / total : 0,
      };
    })
    .sort((left, right) => right.amount - left.amount);
}

/** Expenses per category for one YYYY-MM month, largest first. */
export function getSpendingBreakdown(
  items: readonly Transaction[],
  categories: readonly Category[],
  monthKey: string,
  fallbackColor = '#7A869A',
): SpendingBreakdownRow[] {
  return summariseSpendingByCategory(items.filter((transaction) => isInMonth(transaction, monthKey)), categories, fallbackColor);
}

export interface LedgerFilters {
  search?: string;
  transactionType?: TransactionType | null;
  categoryId?: string | null;
  accountId?: string | null;
  tagId?: string | null;
  /** Inclusive YYYY-MM-DD bounds. When neither is set, `monthKey` applies. */
  startDate?: string | null;
  endDate?: string | null;
  monthKey?: string | null;
}

interface LedgerLookups {
  categoryName?: (categoryId: string | null) => string | undefined;
  accountName?: (accountId: string) => string | undefined;
}

/** Apply search, type, category, account, tag and date filters, newest first. */
export function filterTransactions(items: readonly Transaction[], filters: LedgerFilters, lookups: LedgerLookups = {}): Transaction[] {
  const query = filters.search?.trim().toLowerCase() ?? '';
  const useCustomRange = Boolean(filters.startDate || filters.endDate);

  const matches = items.filter((transaction) => {
    if (filters.transactionType && transaction.transactionType !== filters.transactionType) return false;
    if (filters.categoryId && transaction.categoryId !== filters.categoryId) return false;
    if (filters.accountId && transaction.accountId !== filters.accountId) return false;
    if (filters.tagId && !transaction.tagIds.includes(filters.tagId)) return false;

    if (useCustomRange) {
      if (filters.startDate && transaction.date < filters.startDate) return false;
      if (filters.endDate && transaction.date > filters.endDate) return false;
    } else if (filters.monthKey && !isInMonth(transaction, filters.monthKey)) {
      return false;
    }

    if (query) {
      const haystack = [
        transaction.description,
        lookups.categoryName?.(transaction.categoryId) ?? '',
        lookups.accountName?.(transaction.accountId) ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  return sortTransactionsNewestFirst(matches);
}

/** Number of non-date filters plus one when a custom date range is active. */
export function countActiveFilters(filters: LedgerFilters) {
  return (
    [filters.transactionType, filters.categoryId, filters.accountId, filters.tagId].filter(Boolean).length
    + (filters.startDate || filters.endDate ? 1 : 0)
  );
}

export type ActiveFilterKey = 'transactionType' | 'categoryId' | 'accountId' | 'tagId' | 'dates';

export interface ActiveFilterLookups {
  categoryName?: (categoryId: string) => string | undefined;
  accountName?: (accountId: string) => string | undefined;
  tagName?: (tagId: string) => string | undefined;
  /** The period label for a custom date range, e.g. "3 Oct – 9 Oct". */
  rangeLabel?: string;
}

/**
 * One removable chip per active filter, in the order the Filters sheet lists them, so the
 * ledger can show what is filtered (Expense, Food, DBS, #trip, 3 Oct – 9 Oct) rather than a count.
 * A name that cannot be found falls back to a generic word, never an id.
 */
export function describeActiveFilters(filters: LedgerFilters, lookups: ActiveFilterLookups = {}): { key: ActiveFilterKey; label: string }[] {
  const chips: { key: ActiveFilterKey; label: string }[] = [];
  if (filters.transactionType) chips.push({ key: 'transactionType', label: filters.transactionType === 'income' ? 'Income' : 'Expense' });
  if (filters.categoryId) chips.push({ key: 'categoryId', label: lookups.categoryName?.(filters.categoryId) ?? 'Category' });
  if (filters.accountId) chips.push({ key: 'accountId', label: lookups.accountName?.(filters.accountId) ?? 'Account' });
  if (filters.tagId) {
    const tag = lookups.tagName?.(filters.tagId);
    chips.push({ key: 'tagId', label: tag ? `#${tag}` : 'Tag' });
  }
  if (filters.startDate || filters.endDate) chips.push({ key: 'dates', label: lookups.rangeLabel ?? 'Custom dates' });
  return chips;
}

export interface LedgerSection<T> {
  dateKey: string;
  data: T[];
}

/** Group an already-sorted ledger into per-day sections for a SectionList. */
export function groupTransactionsByDate<T extends Pick<Transaction, 'date'>>(items: readonly T[]): LedgerSection<T>[] {
  const sections: LedgerSection<T>[] = [];
  for (const item of items) {
    const current = sections[sections.length - 1];
    if (current && current.dateKey === item.date) {
      current.data.push(item);
    } else {
      sections.push({ dateKey: item.date, data: [item] });
    }
  }
  return sections;
}

/** Every month that has a transaction plus the current month, newest first. */
export function getTransactionMonthOptions(items: readonly Pick<Transaction, 'date'>[], latestMonth: string) {
  const months = new Set([latestMonth]);
  for (const item of items) {
    const month = item.date.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(month)) months.add(month);
  }
  return [...months].sort((left, right) => right.localeCompare(left));
}

export interface AccountSpendingRow {
  account: Account;
  amount: number;
  count: number;
  /** Fraction of the range's expenses that have an account. */
  share: number;
}

/**
 * Expenses paid from each account (cards, banks, cash, e-wallets), most used first (PRD 5.2 item 7), so a month
 * reads "Citi card S$400, DBS S$200". Archived accounts count when used in the range; accounts
 * with no spending are left out.
 */
export function summariseSpendingByAccount(items: readonly Transaction[], accounts: readonly Account[]): AccountSpendingRow[] {
  const byId = new Map(accounts.map((item) => [item.id, item]));
  const totals = new Map<string, { amount: number; count: number }>();
  let total = 0;
  for (const transaction of items) {
    if (transaction.transactionType !== 'expense' || !transaction.accountId || !byId.has(transaction.accountId)) continue;
    const magnitude = transactionMagnitude(transaction);
    const row = totals.get(transaction.accountId) ?? { amount: 0, count: 0 };
    totals.set(transaction.accountId, { amount: row.amount + magnitude, count: row.count + 1 });
    total += magnitude;
  }
  return [...totals.entries()]
    .map(([id, row]) => ({ account: byId.get(id)!, ...row, share: total > 0 ? row.amount / total : 0 }))
    .sort((left, right) => right.amount - left.amount || right.count - left.count);
}

export interface ExpectedIncome {
  amount: number;
  /** Earliest date a recurring income is still due this month; null when based on last month. */
  date: string | null;
  source: 'recurring' | 'last_month';
}

function previousMonthKey(monthKey: string) {
  const [year, month] = monthKey.split('-').map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
}

/**
 * Income a month can still expect before any has been recorded (owner, 5 Dec 2026), so Home's
 * Money Pulse can show "On track to save" before payday. Recurring income rules still due later in
 * the month come first; otherwise last month's income is used. Null once income is recorded, or
 * when there is nothing to go on.
 */
export function expectedMonthIncome(
  items: readonly Transaction[],
  rules: readonly RecurringRule[],
  monthKey: string,
  today: string,
): ExpectedIncome | null {
  if (getMonthSummary(items, monthKey).income > 0) return null;

  let amount = 0;
  let date: string | null = null;
  for (const rule of rules) {
    if (rule.paused || rule.template.transactionType !== 'income' || !isValidDateKey(rule.startDate)) continue;
    const value = Math.abs(Number(rule.template.amount)) || 0;
    for (let index = Math.max(0, rule.nextIndex), steps = 0; steps < 60; index += 1, steps += 1) {
      const due = occurrenceDate(rule.startDate, rule.frequency, index);
      if (due.slice(0, 7) > monthKey || (rule.endDate && due > rule.endDate)) break;
      if (due.slice(0, 7) !== monthKey || due <= today) continue;
      amount += value;
      if (!date || due < date) date = due;
    }
  }
  if (amount > 0) return { amount, date, source: 'recurring' };

  const lastMonth = getMonthSummary(items, previousMonthKey(monthKey)).income;
  return lastMonth > 0 ? { amount: lastMonth, date: null, source: 'last_month' } : null;
}
