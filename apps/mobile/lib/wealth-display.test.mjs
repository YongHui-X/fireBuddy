import assert from 'node:assert/strict';
import test from 'node:test';
import { recentAccountId, transactionPickerAccounts } from './recent-account.ts';

test('new transactions prefer the most recently used manual account', () => {
  const accounts = [{ id: 'bank', isDefault: true }, { id: 'maribank', isDefault: false }];
  const transactions = [
    { accountId: 'bank', createdAt: '2026-10-18T10:00:00Z', updatedAt: '2026-10-18T10:00:00Z' },
    { accountId: 'maribank', createdAt: '2026-10-19T10:00:00Z', updatedAt: '2026-10-19T10:00:00Z' },
  ];
  assert.equal(recentAccountId(accounts, transactions), 'maribank');
  assert.equal(recentAccountId(accounts, [{ ...transactions[0], updatedAt: '2026-10-20T10:00:00Z' }, transactions[1]]), 'bank');
});

test('automatic repeats and removed accounts do not become the default', () => {
  const accounts = [{ id: 'bank', isDefault: true }, { id: 'maribank', isDefault: false }];
  const transactions = [
    { accountId: 'maribank', createdAt: '2026-10-18T10:00:00Z', updatedAt: '2026-10-18T10:00:00Z' },
    { accountId: 'bank', createdAt: '2026-10-19T10:00:00Z', updatedAt: '2026-10-19T10:00:00Z', recurringId: 'rule' },
  ];
  assert.equal(recentAccountId(accounts, transactions), 'maribank');
  assert.equal(recentAccountId(accounts.slice(0, 1), transactions), 'bank');
  assert.equal(recentAccountId(accounts, []), 'bank');
});

test('transaction picker shows credit cards first without hiding other accounts', () => {
  const accounts = [
    { id: 'cash', type: 'cash' },
    { id: 'bank', type: 'bank' },
    { id: 'card', type: 'credit_card' },
    { id: 'other-card', type: 'credit_card' },
  ];
  assert.deepEqual(transactionPickerAccounts(accounts).map((account) => account.id), ['card', 'other-card', 'cash', 'bank']);
  assert.deepEqual(accounts.map((account) => account.id), ['cash', 'bank', 'card', 'other-card']);
});
