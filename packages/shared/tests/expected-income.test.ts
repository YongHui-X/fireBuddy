import { describe, expect, it } from 'vitest';

import { expectedMonthIncome, type RecurringRule, type Transaction } from '../src/index';

const tx = (date: string, amount: string, transactionType: Transaction['transactionType'] = 'income') =>
  ({ id: `${date}-${amount}`, accountId: 'dbs', amount, transactionType, date }) as Transaction;

const rule = (startDate: string, amount: string, extra: Partial<RecurringRule> = {}): RecurringRule => ({
  id: `r-${startDate}`,
  template: { transactionType: 'income', amount, categoryId: null, accountId: 'dbs', description: 'Salary', tagIds: [] },
  frequency: 'monthly',
  startDate,
  nextIndex: 1,
  endDate: null,
  paused: false,
  createdAt: '',
  updatedAt: '',
  ...extra,
});

describe('expectedMonthIncome', () => {
  it('is null once income is recorded this month', () => {
    expect(expectedMonthIncome([tx('2026-12-02', '100')], [rule('2026-11-25', '5000')], '2026-12', '2026-12-05')).toBeNull();
  });

  it('uses a monthly income rule still due later this month', () => {
    expect(expectedMonthIncome([tx('2026-12-01', '40', 'expense')], [rule('2026-11-25', '5000')], '2026-12', '2026-12-05'))
      .toEqual({ amount: 5000, date: '2026-12-25', source: 'recurring' });
  });

  it('ignores paused rules and expense rules', () => {
    const expense = rule('2026-11-20', '900', { template: { ...rule('2026-11-20', '900').template, transactionType: 'expense' } });
    expect(expectedMonthIncome([], [rule('2026-11-25', '5000', { paused: true }), expense], '2026-12', '2026-12-05')).toBeNull();
  });

  it('adds every weekly occurrence left in the month', () => {
    // Weekly from 2 Dec, next due 9 Dec: on the 15th, 16, 23 and 30 Dec are still to come.
    const weekly = rule('2026-12-02', '200', { frequency: 'weekly', nextIndex: 1 });
    expect(expectedMonthIncome([], [weekly], '2026-12', '2026-12-15'))
      .toEqual({ amount: 600, date: '2026-12-16', source: 'recurring' });
  });

  it('falls back to last month when there is no rule', () => {
    expect(expectedMonthIncome([tx('2026-11-25', '4800'), tx('2026-11-03', '200')], [], '2026-12', '2026-12-05'))
      .toEqual({ amount: 5000, date: null, source: 'last_month' });
  });

  it('looks back to December for January', () => {
    expect(expectedMonthIncome([tx('2026-12-25', '4800')], [], '2027-01', '2027-01-05')?.amount).toBe(4800);
  });

  it('is null with no rule and no income last month', () => {
    expect(expectedMonthIncome([tx('2026-12-01', '40', 'expense')], [], '2026-12', '2026-12-05')).toBeNull();
  });
});
