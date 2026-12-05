import { describe, expect, it } from 'vitest';
import { draftToCreateInput, getDeviceDateKey, type Account, type Transaction } from '@firebuddy/shared';
import { createMobileTransactionDraft, validateMobileTransactionDraft } from './transaction-entry';

const account: Account = { id: 'cash', name: 'Cash', type: 'cash', isDefault: true, userId: 'local', color: '#FFC300', lastFour: null, createdAt: '', updatedAt: '' };
const newDraft = () => ({ ...createMobileTransactionDraft({ accounts: [account], categories: [] }), accountCurrency: 'SGD' });

describe('mobile transaction entry', () => {
  it('requires an explicit account choice even when a default account exists', () => {
    const draft = newDraft();
    expect(draft.accountId).toBe('');
    expect(draft.categoryId).toBe('');
    expect(draft.date).toBe(getDeviceDateKey());
    expect(validateMobileTransactionDraft(draft, [account])).toHaveProperty('amount');
    expect(validateMobileTransactionDraft({ ...draft, amount: '12' }, [account])).toEqual({ accountId: 'Select an account.', categoryId: 'Pick a category.' });
  });

  it.each(['expense', 'income'] as const)('saves %s with amount, account and category supplied', (transactionType) => {
    const categoryId = transactionType === 'expense' ? 'food' : 'salary';
    const draft = { ...newDraft(), transactionType, amount: '12.50', accountId: account.id, categoryId };
    expect(validateMobileTransactionDraft(draft, [account])).toEqual({});
    expect(draftToCreateInput(draft)).toMatchObject({ amount: '12.50', accountId: account.id, categoryId, tagIds: [], date: getDeviceDateKey(), transactionType });
    expect(draftToCreateInput(draft).description).toBe(transactionType === 'income' ? 'Unnamed income' : 'Unnamed expense');
  });

  it.each(['expense', 'income'] as const)('blocks a %s without a category after amount and account are entered', (transactionType) => {
    expect(validateMobileTransactionDraft({ ...newDraft(), transactionType, amount: '12.50', accountId: account.id }, [account]))
      .toEqual({ categoryId: 'Pick a category.' });
  });

  it('rejects invalid money and accounts removed while the form is open', () => {
    for (const amount of ['', '0', '-2', 'NaN', 'Infinity']) {
      expect(validateMobileTransactionDraft({ ...newDraft(), amount, accountId: account.id }, [account]).amount).toBeTruthy();
    }
    expect(validateMobileTransactionDraft({ ...newDraft(), amount: '12', accountId: account.id }, []).accountId).toBeTruthy();
  });

  it('still checks foreign values when the optional foreign currency is used', () => {
    expect(validateMobileTransactionDraft({ ...newDraft(), amount: '12', accountId: account.id, originalCurrency: 'MYR', originalAmount: '' }, [account]).amount).toBeTruthy();
  });

  it('preserves source values and an empty category when editing or duplicating', () => {
    const from: Transaction = { id: 'saved', userId: 'local', transactionType: 'expense', amount: '15.00', accountId: account.id, categoryId: null, description: '', date: '2026-10-20', tagIds: [], createdAt: '', updatedAt: '' };
    const draft = createMobileTransactionDraft({ accounts: [account], categories: [], from });
    expect(draft).toMatchObject({ amount: '15.00', accountId: account.id, categoryId: '', date: from.date });
    expect(validateMobileTransactionDraft(draft, [account])).toEqual({ categoryId: 'Pick a category.' });
    expect(validateMobileTransactionDraft({ ...draft, categoryId: 'food' }, [account])).toEqual({});
  });
});
