// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { classifyWealthPosition, getDeviceDateKey } from '@firebuddy/shared';
import { FireBuddyStoreProvider, useFireBuddy } from './fire-buddy-store';
import { useWealth } from '../hooks/use-wealth';
import { selectMobileWealth } from './wealth-display';
import { useEmber } from '../hooks/use-ember';
import { streamEmber } from './ember-api';

const storage = vi.hoisted(() => new Map());
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {
  getItem: vi.fn(async (key) => storage.get(key) ?? null),
  multiGet: vi.fn(async (keys) => keys.map((key) => [key, storage.get(key) ?? null])),
  multiSet: vi.fn(async (pairs) => pairs.forEach(([key, value]) => storage.set(key, value))),
  setItem: vi.fn(async (key, value) => storage.set(key, value)),
} }));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('./privacy', () => ({ usePrivacy: () => ({ money: (value) => String(value) }) }));
vi.mock('./ai-preference', () => ({ useAiPreference: () => ({ enabled: true }) }));
vi.mock('./user-profile', () => ({
  useRegion: () => ({ country: 'SG', currency: 'SGD', isSingapore: true }),
  useUserProfile: () => ({ nickname: 'Test user' }),
}));
vi.mock('./ember-api', () => ({
  MAX_EMBER_QUESTION_LENGTH: 2000,
  getEmberAvailability: () => ({ available: true }),
  EmberRequestError: class extends Error {},
  streamEmber: vi.fn(async (_request, handlers) => handlers.onDelta('Check your balances in Wealth.')),
}));

let root;
let container;
let store;
let wealth;
let ember;

function Probe() {
  store = useFireBuddy();
  wealth = useWealth();
  ember = useEmber();
  return React.createElement('div', null, wealth.netWorth);
}

/** Exercise the actual persisted store and the hook shared by Home and Wealth. */
async function mount() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(React.createElement(FireBuddyStoreProvider, null, React.createElement(Probe))));
  expect(store.hydrated).toBe(true);
}

/** Add the same position/snapshot input emitted by the Wealth form. */
async function add(type, amount, includeInFi = false, kind = 'asset', locked = false, date = getDeviceDateKey()) {
  let position;
  await act(async () => {
    position = store.addPosition({
      name: type, positionKind: kind, positionType: type, ...classifyWealthPosition(type, locked),
      includeInFi, isEmergencyFund: false, currency: 'SGD',
    }, { valueDate: date, amount });
  });
  return position;
}

beforeEach(() => {
  storage.clear();
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-28T02:00:00Z'));
  vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('updates negative net worth when cash is added instead of freezing at zero', async () => {
  await mount();
  await add('loan', '500.00', false, 'liability');
  expect(container.textContent).toBe('-500');
  await add('cash', '100.00');
  expect(container.textContent).toBe('-400');
  await add('investment', '200.00');
  expect(wealth.netWorth).toBe(-200);
});

it('keeps property in net worth while FI selection and dated values persist across reloads', async () => {
  await mount();
  await add('cash', '100.00');
  await add('mortgage', '500.00', false, 'liability');
  const house = await add('property', '1000.00');
  expect(wealth.assetTotal).toBe(1100);
  expect(wealth.netWorth).toBe(600);
  expect(wealth.fiAssetTotal).toBe(0);
  await act(async () => store.updatePosition(house.id, { includeInFi: true }));
  expect(container.textContent).toBe('600');
  expect(wealth.fiAssetTotal).toBe(1000);
  await act(async () => store.addSnapshot(house.id, { valueDate: getDeviceDateKey(), amount: '2000.00' }));
  expect(wealth.netWorth).toBe(1600);
  expect(wealth.fiAssetTotal).toBe(2000);
  await act(async () => root.unmount());
  container.remove();
  await mount();
  expect(wealth.netWorth).toBe(1600);
  await act(async () => store.updatePosition(house.id, { includeInFi: false }));
  expect(wealth.netWorth).toBe(1600);
  expect(wealth.fiAssetTotal).toBe(0);
  expect(wealth.assetTotal).toBe(2100);
});

it('counts CPF and locked assets in net worth independently of FI selection and drops archives', async () => {
  await mount();
  const cpf = await add('cpf', '300.00');
  const locked = await add('investment', '200.00', false, 'asset', true);
  expect(wealth.netWorth).toBe(500);
  expect(wealth.fiAssetTotal).toBe(0);
  expect(wealth.assetTotal).toBe(500);
  await act(async () => store.updatePosition(cpf.id, { includeInFi: true }));
  expect(wealth.netWorth).toBe(500);
  expect(wealth.fiAssetTotal).toBe(300);
  await act(async () => store.updatePosition(locked.id, { includeInFi: true }));
  expect(wealth.netWorth).toBe(500);
  expect(wealth.fiAssetTotal).toBe(500);
  await act(async () => store.archivePosition(cpf.id));
  expect(wealth.netWorth).toBe(200);
  expect(wealth.fiAssetTotal).toBe(200);
});

it('compares complete dates independently of FI selection and suppresses incomplete dates', async () => {
  await mount();
  const now = new Date();
  const prior = getDeviceDateKey(new Date(now.getFullYear(), now.getMonth(), 0));
  const house = await add('property', '1000.00', false, 'asset', false, prior);
  await act(async () => store.addSnapshot(house.id, { valueDate: getDeviceDateKey(), amount: '1500.00' }));
  // The starting Cash wallet has no balance, but cash is optional (owner, 28 Nov 2026).
  expect(wealth.monthlyChange).toBe(500);
  await act(async () => store.adoptAccountBalance(wealth.assetRows.find((row) => row.balance === null).position, { valueDate: prior, amount: '0.00' }));
  expect(wealth.monthlyChange).toBe(500);
  await act(async () => store.updatePosition(house.id, { includeInFi: true }));
  expect(wealth.monthlyChange).toBe(500);
  await act(async () => store.addAccount({ name: 'Unvalued bank', type: 'bank', color: '#000000' }));
  expect(wealth.monthlyChange).toBeNull();
});

/** Keep event timestamps distinct while testing the same local valuation day. */
function tick() {
  vi.setSystemTime(new Date(Date.now() + 1000));
}

/** Log a purchase through the real store without bypassing its account balance logic. */
async function spend(accountId, amount) {
  tick();
  await act(async () => store.addTransaction({ accountId, categoryId: null, description: 'Purchase', amount, date: getDeviceDateKey(), transactionType: 'expense', tagIds: [] }));
}

it('estimates an account from its transactions without saving a balance, and leaves an unused account needing one', async () => {
  await mount();
  expect(wealth.completeness).toBe('unavailable');
  expect(wealth.accountsNeedingBalances).toHaveLength(1);
  const cash = store.accounts[0];
  await spend(cash.id, '313.00');
  expect(wealth.assetRows[0].balance).toBe(-313);
  expect(wealth.assetRows[0].estimated).toBe(true);
  expect(wealth.netWorth).toBe(-313);
  expect(wealth.completeness).toBe('complete');
  expect(wealth.estimatedValues).toBe(1);
  expect(store.snapshots).toHaveLength(0);
  await act(async () => store.addAccount({ name: 'Unused bank', type: 'bank', color: '#000000' }));
  expect(wealth.accountsNeedingBalances).toHaveLength(1);
  expect(wealth.completeness).toBe('partial');
  await act(async () => store.updateAccount(cash.id, { trackBalance: false }));
  expect(wealth.accountsNeedingBalances).toHaveLength(1);
  const backup = JSON.parse(JSON.stringify(store.exportRecords()));
  await act(async () => store.replaceRecords(backup));
  expect(store.snapshots).toEqual(backup.snapshots);
  expect(store.transactions).toEqual(backup.transactions);
  expect(wealth.completeness).toBe('unavailable');
});

it('uses current balance as a cutoff, supports zero and same-day corrections, and retains overdrafts on reload', async () => {
  await mount();
  let bank;
  await act(async () => bank = store.addAccount({ name: 'Bank', type: 'bank', color: '#000000' }));
  await spend(bank.id, '313.00');
  const automatic = wealth.assetRows.find((row) => row.position.linkedAccountId === bank.id).position;
  expect(wealth.netWorth).toBe(-313);
  tick();
  let position;
  await act(async () => position = store.adoptAccountBalance(automatic, { valueDate: getDeviceDateKey(), amount: '1000.00' }));
  expect(wealth.netWorth).toBe(1000);
  expect(wealth.estimatedValues).toBe(0);
  expect(wealth.completeness).toBe('complete'); // The initial Cash wallet's balance is optional.
  await spend(bank.id, '25.00');
  expect(wealth.netWorth).toBe(975);
  tick();
  await act(async () => store.addSnapshot(position.id, { valueDate: getDeviceDateKey(), amount: '0.00' }));
  expect(wealth.netWorth).toBe(0);
  expect(wealth.assetRows.find((row) => row.position.id === position.id).balance).toBe(0);
  await spend(bank.id, '10.00');
  expect(wealth.netWorth).toBe(-10);
  tick();
  await act(async () => store.addSnapshot(position.id, { valueDate: getDeviceDateKey(), amount: '-200.00' }));
  expect(wealth.netWorth).toBe(-200);
  expect(store.snapshots.filter((snapshot) => snapshot.wealthPositionId === position.id)).toHaveLength(1);
  const backup = JSON.parse(JSON.stringify(store.exportRecords()));
  await act(async () => root.unmount());
  container.remove();
  await mount();
  expect(wealth.netWorth).toBe(-200);
  await act(async () => store.replaceRecords(backup));
  expect(wealth.netWorth).toBe(-200);
  expect(store.snapshots).toEqual(backup.snapshots);
});

it('keeps card purchases unconfirmed until valued, then treats principal repayments as transfers', async () => {
  await mount();
  const cash = store.accounts[0];
  let card;
  await act(async () => card = store.addAccount({ name: 'Card', type: 'credit_card', color: '#000000' }));
  await spend(card.id, '313.00');
  expect(wealth.liabilityRows[0].balance).toBeNull();
  expect(wealth.completeness).toBe('unavailable');
  expect(store.addCardRepayment(card.id, cash.id, '10.00', getDeviceDateKey())).toContain('Add current balance');
  tick();
  await act(async () => {
    store.adoptAccountBalance(wealth.accountsNeedingBalances.find((position) => position.linkedAccountId === cash.id), { valueDate: getDeviceDateKey(), amount: '1000.00' });
    store.correctCardDebt(card.id, '1313.00', getDeviceDateKey());
  });
  expect(wealth).toMatchObject({ netWorth: -313, assetTotal: 1000, liabilityTotal: 1313, completeness: 'complete' });
  expect(wealth.monthlyChange).toBeNull();
  await spend(card.id, '20.00');
  expect(wealth.netWorth).toBe(-333);
  tick();
  await act(async () => expect(store.addCardRepayment(card.id, cash.id, '100.00', getDeviceDateKey())).toBeNull());
  expect(wealth).toMatchObject({ netWorth: -333, assetTotal: 900, liabilityTotal: 1233 });
  await spend(cash.id, '5.00'); // Interest paid from cash reduces net worth.
  expect(wealth.netWorth).toBe(-338);
  expect(selectMobileWealth(store.balancePositions, store.balanceSnapshots, '2026-10-27').completeness).toBe('unavailable');
  tick();
  await act(async () => store.correctCardDebt(card.id, '0.00', getDeviceDateKey()));
  expect(wealth.liabilityRows[0].balance).toBe(0);
  expect(wealth.netWorth).toBe(895);
});

it('counts a full house value minus its mortgage once regardless of FI selection', async () => {
  await mount();
  const house = await add('property', '500000.00');
  await add('mortgage', '300000.00', false, 'liability');
  expect(wealth.netWorth).toBe(200000);
  expect(wealth.fiAssetTotal).toBe(0);
  await act(async () => store.updatePosition(house.id, { includeInFi: true }));
  expect(wealth.netWorth).toBe(200000);
  expect(wealth.fiAssetTotal).toBe(500000);
});

it('accepts an explicitly entered zero card opening balance', async () => {
  await mount();
  await act(async () => store.addAccount({ name: 'Zero card', type: 'credit_card', color: '#000000' }, '0.00'));
  expect(wealth.liabilityRows[0].balance).toBe(0);
  expect(wealth.hasValuedPositions).toBe(true);
});

it('respects explicit card balance exclusions without creating snapshots during a correction', async () => {
  await mount();
  let card;
  await act(async () => card = store.addAccount({ name: 'Excluded card', type: 'credit_card', color: '#000000' }));
  await act(async () => store.updateAccount(card.id, { trackBalance: false }));
  await spend(card.id, '313.00');
  expect(wealth.liabilityRows).toHaveLength(0);
  expect(store.correctCardDebt(card.id, '0.00', getDeviceDateKey())).toContain('excluded');
  expect(store.snapshots).toHaveLength(0);
});

it('omits incomplete net worth from DouDou and masks the same negative total once all balances are confirmed', async () => {
  await mount();
  await add('loan', '1313.00', false, 'liability');
  // A bank account with no balance keeps net worth incomplete; the Cash wallet alone would not.
  let bank;
  await act(async () => bank = store.addAccount({ name: 'Unvalued bank', type: 'bank', color: '#000000' }));
  await act(async () => ember.send('What is my net worth?'));
  expect(streamEmber).toHaveBeenCalledOnce();
  expect(streamEmber.mock.calls[0][0].clientSnapshot.facts.netWorth).toBeNull();
  tick();
  await act(async () => store.adoptAccountBalance(wealth.accountsNeedingBalances.find((item) => item.linkedAccountId === bank.id), { valueDate: getDeviceDateKey(), amount: '1000.00' }));
  expect(wealth.netWorth).toBe(-313);
  await act(async () => ember.send('What is my net worth?'));
  const facts = streamEmber.mock.calls[1][0].clientSnapshot.facts;
  expect(facts.netWorth).not.toBeNull();
  expect(facts.netWorth).not.toBe('-313.00');
  expect(JSON.stringify(facts)).not.toContain('-313');
  expect(facts.snapshotStatus).toBe('current');
  await act(async () => ember.send('What is compound interest?'));
  expect(streamEmber.mock.calls[2][0].clientSnapshot).toBeUndefined();
});

it('splits total assets by type for the Wealth hero, in a fixed order, skipping unvalued and empty groups', async () => {
  await mount();
  await add('property', '500.00');
  await add('cash', '40.00');
  await add('investment', '150.00');
  await add('investment', '50.00');
  await add('other', '10.00');
  await add('mortgage', '300.00', false, 'liability');
  expect(wealth.assetBreakdown).toEqual([
    { group: 'cash', amount: 40 },
    { group: 'investment', amount: 200 },
    { group: 'property', amount: 500 },
    { group: 'other', amount: 10 },
  ]);
  // Debts never enter the breakdown, and with no negative assets it adds up to the total.
  expect(wealth.assetBreakdown.reduce((sum, item) => sum + item.amount, 0)).toBe(wealth.assetTotal);
});
