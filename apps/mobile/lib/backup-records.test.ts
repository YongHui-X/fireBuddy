import { createDemoTransactions, createDemoWealth, demoAccounts, demoCategories, demoTags, findBackupRecordProblem, getDeviceDateKey } from '@firebuddy/shared';
import { expect, it } from 'vitest';

/** A whole backup built from the demo dataset, the same shapes the app writes. */
function demoRecords(): Record<string, any> {
  const today = getDeviceDateKey();
  const wealth = createDemoWealth(today);
  return JSON.parse(JSON.stringify({
    categories: demoCategories,
    accounts: demoAccounts,
    transactions: createDemoTransactions(today),
    tags: demoTags,
    positions: wealth.positions,
    snapshots: wealth.snapshots,
    contributions: wealth.contributions,
    retirementPlan: null,
    essentialCategoryIds: [],
    recurringRules: [],
    cardRepayments: [],
  }));
}

it('accepts the records the app writes', () => {
  expect(findBackupRecordProblem(demoRecords())).toBeNull();
});

it('accepts older backups with no recurring rules or card repayments', () => {
  const records = demoRecords();
  delete records.recurringRules;
  delete records.cardRepayments;
  expect(findBackupRecordProblem(records)).toBeNull();
});

it.each([
  ['a transaction with a numeric date', (r: Record<string, any>) => { r.transactions[0].date = 5; }],
  ['a transaction with no tag list', (r: Record<string, any>) => { r.transactions[0].tagIds = null; }],
  ['a transaction of an unknown type', (r: Record<string, any>) => { r.transactions[0].transactionType = 'transfer'; }],
  ['a transaction with a non numeric amount', (r: Record<string, any>) => { r.transactions[0].amount = 'abc'; }],
  ['an empty transaction row', (r: Record<string, any>) => { r.transactions = [null]; }],
  ['a category with no name', (r: Record<string, any>) => { delete r.categories[0].name; }],
  ['a wealth value with a malformed date', (r: Record<string, any>) => { r.snapshots[0].valueDate = '2026/01/01'; }],
  ['essential categories that are not ids', (r: Record<string, any>) => { r.essentialCategoryIds = [1]; }],
  ['a FIRE plan that is not an object', (r: Record<string, any>) => { r.retirementPlan = 'x'; }],
  ['an empty recurring rule', (r: Record<string, any>) => { r.recurringRules = [{}]; }],
  ['a card repayment with no date', (r: Record<string, any>) => { r.cardRepayments = [{ id: 'r', cardAccountId: 'c', payingAccountId: 'p', amount: '5.00' }]; }],
])('refuses %s', (_name, damage) => {
  const records = demoRecords();
  damage(records);
  expect(findBackupRecordProblem(records)).toContain('damaged');
});
