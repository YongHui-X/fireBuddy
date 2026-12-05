// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { classifyWealthPosition, getDeviceDateKey } from '@firebuddy/shared';
import { FireBuddyStoreProvider, useFireBuddy } from './fire-buddy-store';
import { transactionPickerAccounts } from './recent-account';
import { STORAGE_KEYS } from './storage-keys';

const storage = vi.hoisted(() => new Map());
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {
  multiGet: vi.fn(async (keys) => keys.map((key) => [key, storage.get(key) ?? null])),
  multiSet: vi.fn(async (pairs) => pairs.forEach(([key, value]) => storage.set(key, value))),
  setItem: vi.fn(async (key, value) => storage.set(key, value)),
} }));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));

let root;
let container;
let store;

function Probe() {
  store = useFireBuddy();
  return React.createElement('div', null, transactionPickerAccounts(store.accounts).map((account) =>
    React.createElement('button', { key: account.id, 'data-account-id': account.id }, account.name)));
}

/** Mount the real provider and wait for its local records to hydrate. */
async function mountStore() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(React.createElement(FireBuddyStoreProvider, null, React.createElement(Probe))));
  expect(store.hydrated).toBe(true);
}

beforeEach(() => {
  storage.clear();
  vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});

it('makes a Wealth-created card selectable, persists it, and keeps its debt after a purchase and reload', async () => {
  await mountStore();
  const date = getDeviceDateKey();
  let debt;
  await act(async () => {
    debt = store.addPosition({
      name: 'MariBank', positionKind: 'liability', positionType: 'credit_card', ...classifyWealthPosition('credit_card', false),
      includeInFi: false, isEmergencyFund: false, currency: 'SGD', originalPrincipal: '100.00',
    }, { valueDate: date, amount: '100.00' });
  });
  const option = transactionPickerAccounts(store.accounts).find((account) => account.name === 'MariBank');
  expect(container.querySelector(`[data-account-id="${option.id}"]`)?.textContent).toBe('MariBank');
  expect(store.positions.find((position) => position.id === debt.id).linkedAccountId).toBe(option.id);
  expect(JSON.parse(storage.get(STORAGE_KEYS.accounts)).find((account) => account.id === option.id)).toBeDefined();

  await act(async () => store.addTransaction({
    accountId: option.id, categoryId: null, amount: '25.00', date, description: 'Lunch', transactionType: 'expense', tagIds: [],
  }));
  expect(store.balanceSnapshots.filter((snapshot) => snapshot.wealthPositionId === debt.id).at(-1).amount).toBe('125.00');
  await act(async () => root.unmount());
  container.remove();
  await mountStore();
  expect(store.accounts.filter((account) => account.id === option.id)).toHaveLength(1);
  expect(container.querySelector(`[data-account-id="${option.id}"]`)?.textContent).toBe('MariBank');
  expect(store.balanceSnapshots.filter((snapshot) => snapshot.wealthPositionId === debt.id).at(-1).amount).toBe('125.00');
});

it('repairs an already saved Wealth-only card during provider hydration and persists the new account', async () => {
  const date = getDeviceDateKey();
  const timestamp = new Date().toISOString();
  storage.set(STORAGE_KEYS.seededOn, 'fresh');
  storage.set(STORAGE_KEYS.accounts, '[]');
  storage.set(STORAGE_KEYS.positions, JSON.stringify([{
    id: 'old-card', userId: 'user', name: 'Existing card', positionKind: 'liability', positionType: 'credit_card',
    ...classifyWealthPosition('credit_card', false), includeInFi: false, isEmergencyFund: false, currency: 'SGD',
    linkedAccountId: null, isArchived: false, archivedAt: null, latestSnapshot: null, createdAt: timestamp, updatedAt: timestamp,
  }]));
  storage.set(STORAGE_KEYS.snapshots, JSON.stringify([{
    id: 'old-opening', userId: 'user', wealthPositionId: 'old-card', valueDate: date, amount: '80.00', createdAt: timestamp, updatedAt: timestamp,
  }]));
  await mountStore();
  expect(container.textContent).toContain('Existing card');
  expect(store.accounts).toHaveLength(1);
  expect(store.accounts[0].type).toBe('credit_card');
  expect(store.balanceSnapshots.filter((snapshot) => snapshot.wealthPositionId === 'old-card').at(-1).amount).toBe('80.00');
  expect(JSON.parse(storage.get(STORAGE_KEYS.accounts))).toHaveLength(1);
});
