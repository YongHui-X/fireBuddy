import { describe, expect, it } from 'vitest';

import { summariseSpendingByAccount, type Account, type Transaction } from '../src/index';

const account = (id: string, type: Account['type'], extra: Partial<Account> = {}): Account => ({
  id, userId: 'u', name: id, type, color: '#000', lastFour: null, isDefault: false, createdAt: '', updatedAt: '', ...extra,
});
const spend = (accountId: string | null, amount: string, transactionType: Transaction['transactionType'] = 'expense') =>
  ({ id: `${accountId}-${amount}`, accountId, amount, transactionType, date: '2026-11-01' }) as Transaction;

describe('summariseSpendingByAccount', () => {
  const accounts = [account('visa', 'credit_card'), account('amex', 'credit_card'), account('old', 'credit_card', { archivedAt: '2026-11-02' }), account('dbs', 'bank')];

  it('totals expenses per account of any type, most used first, with shares and counts', () => {
    const rows = summariseSpendingByAccount([spend('visa', '30'), spend('dbs', '200'), spend('amex', '100'), spend('visa', '20.50')], accounts);
    expect(rows.map((row) => [row.account.id, row.amount, row.count])).toEqual([['dbs', 200, 1], ['amex', 100, 1], ['visa', 50.5, 2]]);
    expect(rows.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(1);
    expect(rows[0].share).toBeCloseTo(200 / 350.5);
  });

  it('ignores income, expenses with no account and unknown accounts', () => {
    expect(summariseSpendingByAccount([spend('visa', '50', 'income'), spend(null, '10'), spend('gone', '5')], accounts)).toEqual([]);
  });

  it('keeps archived cards that were used and leaves out unused cards', () => {
    const rows = summariseSpendingByAccount([spend('old', '12')], accounts);
    expect(rows.map((row) => row.account.id)).toEqual(['old']);
    expect(rows[0].share).toBe(1);
  });
});
