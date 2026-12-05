import assert from 'node:assert/strict';
import test from 'node:test';

import { cardDebtHistory, cardDebtPositions, filterCardRepayments, linkedCardDebt, repaymentCashMoves, repaymentCsvRows, repaymentError, restoreCardRepayments } from './card-debt.ts';

const account = { id: 'card', name: 'Card', type: 'credit_card', createdAt: '2026-10-01T08:00:00.000Z', updatedAt: '2026-10-01T08:00:00.000Z', userId: 'user' };
const position = cardDebtPositions([account], [])[0];
const opening = { id: 'opening', userId: 'user', wealthPositionId: position.id, valueDate: '2026-10-01', amount: '100.00', createdAt: '2026-10-01T08:00:00.000Z', updatedAt: '2026-10-01T08:00:00.000Z' };
const purchase = { id: 'purchase', accountId: account.id, amount: '40.00', date: '2026-10-02', transactionType: 'expense', createdAt: '2026-10-02T08:00:00.000Z' };
const credit = { ...purchase, id: 'credit', amount: '10.00', date: '2026-10-03', transactionType: 'income', createdAt: '2026-10-03T08:00:00.000Z' };
const repayment = { id: 'repayment', cardAccountId: account.id, payingAccountId: 'bank', amount: '30.00', date: '2026-10-04', createdAt: '2026-10-04T08:00:00.000Z', updatedAt: '2026-10-04T08:00:00.000Z' };
const balance = (snapshots, transactions = [], repayments = [], asOf = '2026-10-31') => Number(cardDebtHistory(account, position, snapshots, transactions, repayments, asOf).at(-1)?.amount ?? 0);

test('opening debt, purchases, credits and partial and full repayments', () => {
  assert.equal(balance([opening]), 100);
  assert.equal(balance([opening], [purchase]), 140);
  assert.equal(balance([opening], [purchase, credit]), 130);
  assert.equal(balance([opening], [purchase, credit], [repayment]), 100);
  assert.equal(balance([opening], [purchase, credit], [{ ...repayment, amount: '130.00' }]), 0);
  assert.equal(repaymentError(131, 130), 'Repayment exceeds the amount owed.');
  assert.equal(repaymentError(130, 130), null);
});

test('credits floor at zero and a later dated correction resets the debt', () => {
  const largeCredit = { ...credit, amount: '300.00' };
  const correction = { ...opening, id: 'correction', valueDate: '2026-10-05', amount: '25.00', createdAt: '2026-10-05T08:00:00.000Z', updatedAt: '2026-10-05T08:00:00.000Z' };
  assert.equal(balance([opening], [largeCredit]), 0);
  assert.equal(balance([opening, correction], [purchase, credit]), 25);
  assert.equal(balance([opening, correction], [purchase, credit], [], '2026-10-04'), 130);
});

test('missing balances stay unvalued and the first current balance does not confirm earlier purchases', () => {
  assert.deepEqual(cardDebtHistory(account, position, [], [purchase], [], '2026-10-31'), []);
  const correction = { ...opening, valueDate: '2026-10-02', amount: '80.00', createdAt: purchase.createdAt, updatedAt: purchase.createdAt };
  const history = cardDebtHistory(account, position, [correction], [purchase], [], '2026-10-31');
  assert.equal(history.length, 1);
  assert.equal(history[0].amount, '80.00');
  assert.equal(balance([correction], [purchase], [], '2026-10-01'), 0);
  assert.equal(balance([correction], [{ ...purchase, createdAt: '2026-10-02T09:00:00.000Z' }]), 120);
});

test('editing or deleting purchases and repayments recalculates both sides of net worth', () => {
  const cash = 500;
  const before = cash - balance([opening], [purchase, credit]);
  const after = (cash - 30) - balance([opening], [purchase, credit], [repayment]);
  assert.equal(after, before);
  assert.equal(balance([opening], [credit], [repayment]), 60);
  assert.equal(balance([opening], [purchase, credit], []), 130);
  assert.deepEqual(repaymentCashMoves([repayment]).map((item) => [item.accountId, item.transactionType, item.amount]), [['bank', 'expense', '30.00']]);
});

test('existing cards yield one synthetic debt until linked to a manual debt', () => {
  assert.equal(cardDebtPositions([account], []).length, 1);
  const older = { ...position, id: 'opening-position', linkedAccountId: account.id, updatedAt: '2026-10-01T08:00:00.000Z' };
  const manual = { ...position, id: 'manual', linkedAccountId: account.id, updatedAt: '2026-10-05T08:00:00.000Z' };
  assert.equal(cardDebtPositions([account], [older, manual]).length, 0);
  assert.equal(linkedCardDebt([older, manual], account.id)?.id, 'manual');
});

test('older backups restore with no repayments', () => {
  assert.deepEqual(restoreCardRepayments(undefined), []);
  assert.deepEqual(restoreCardRepayments([repayment]), [repayment]);
});

test('ledger filters include transfers by both accounts, date and search', () => {
  const name = (id) => id === 'card' ? 'Card' : 'Bank';
  assert.equal(filterCardRepayments([repayment], { monthKey: '2026-10', accountId: 'card' }, name).length, 1);
  assert.equal(filterCardRepayments([repayment], { monthKey: '2026-10', accountId: 'bank' }, name).length, 1);
  assert.equal(filterCardRepayments([repayment], { monthKey: '2026-09' }, name).length, 0);
  assert.equal(filterCardRepayments([repayment], { startDate: '2026-10-05' }, name).length, 0);
  assert.equal(filterCardRepayments([repayment], { monthKey: '2026-10', search: 'bank' }, name).length, 1);
  assert.equal(filterCardRepayments([repayment], { monthKey: '2026-10', transactionType: 'expense' }, name).length, 0);
  assert.equal(filterCardRepayments([repayment], { monthKey: '2026-10', categoryId: 'food' }, name).length, 0);
});

test('CSV exports a transfer with a negative cash movement and no category', () => {
  const row = repaymentCsvRows([repayment], (id) => id === 'card' ? 'Card' : 'Bank')[0].split(',');
  assert.equal(row[2], 'transfer');
  assert.equal(row[4], '-30.00');
  assert.equal(row[5], '');
  assert.equal(row[7], 'Bank');
});

test('mobile CSV repayments carry matching currency columns and explicit precision', () => {
  const row = repaymentCsvRows([repayment], () => 'Account', 'JPY', 0)[0].split(',');
  assert.equal(row.length, 17);
  assert.equal(row[4], '-30');
  assert.deepEqual(row.slice(13), ['JPY', '', '', '']);
});
