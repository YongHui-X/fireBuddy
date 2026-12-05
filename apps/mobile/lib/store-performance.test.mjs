// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BACKUP_FORMAT, encryptBackup, decryptBackup, getDeviceDateKey } from '@firebuddy/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FireBuddyStoreProvider, useFireBuddy, useFireBuddyStatus } from './fire-buddy-store';
import { createRecordPersistence } from './record-persistence';
import { STORAGE_KEYS, TRANSACTION_MONTHS_KEY, UNDATED_MONTH, transactionMonthKey } from './storage-keys';
import { createMobileDemoRetirementPlan } from './salary-plan';

const storage = vi.hoisted(() => new Map());
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {
  multiGet: vi.fn(async (keys) => keys.map((key) => [key, storage.get(key) ?? null])),
  multiSet: vi.fn(async (pairs) => pairs.forEach(([key, value]) => storage.set(key, value))),
  multiRemove: vi.fn(async (keys) => keys.forEach((key) => storage.delete(key))),
  setItem: vi.fn(async (key, value) => storage.set(key, value)),
} }));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));

let root;
let container;
let store;
let status;
let recordRenders;
let statusRenders;

function RecordsProbe() {
  store = useFireBuddy();
  recordRenders += 1;
  return null;
}

function StatusProbe() {
  status = useFireBuddyStatus();
  statusRenders += 1;
  return null;
}

/** Exercise real hydration and effects with local storage and native lifecycle fakes. */
async function mountStore({ expectHydrated = true } = {}) {
  container = document.createElement('div');
  root = createRoot(container);
  await act(async () => root.render(React.createElement(FireBuddyStoreProvider, null,
    React.createElement(RecordsProbe), React.createElement(StatusProbe))));
  if (expectHydrated) expect(store.hydrated).toBe(true);
}

async function unmountStore() {
  await act(async () => root.unmount());
  root = undefined;
}

const thisMonth = () => getDeviceDateKey().slice(0, 7);
const monthRowPrefix = transactionMonthKey('');
const writtenKeys = () => AsyncStorage.multiSet.mock.calls.flatMap(([pairs]) => pairs.map(([key]) => key));
/** Every transaction saved on the phone, read back from the month rows the index lists. */
const storedLedger = () => JSON.parse(storage.get(TRANSACTION_MONTHS_KEY) ?? '[]').flatMap((month) => JSON.parse(storage.get(transactionMonthKey(month)) ?? '[]'));
const row = (id, date) => ({ id, userId: 'u', categoryId: null, accountId: 'a', description: id, amount: '10.00', date, transactionType: 'expense', createdAt: `${date}T00:00:00.000Z`, updatedAt: `${date}T00:00:00.000Z`, tagIds: [] });

/** Add one transaction through the same action used by the transaction sheet. */
async function addExpense(amount = '25.00') {
  await act(async () => store.addTransaction({
    accountId: store.accounts[0].id, categoryId: null, amount,
    date: getDeviceDateKey(), description: 'Lunch', transactionType: 'expense', tagIds: [],
  }));
}

beforeEach(() => {
  storage.clear();
  vi.clearAllMocks();
  recordRenders = 0;
  statusRenders = 0;
  vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  root = undefined;
  vi.unstubAllGlobals();
});

it('does not write unchanged records back on a later launch', async () => {
  await mountStore();
  await addExpense();
  await act(async () => root.unmount());
  AsyncStorage.multiSet.mockClear();
  await mountStore();
  const written = writtenKeys();
  expect(written).not.toContain(STORAGE_KEYS.transactions);
  expect(written).not.toContain(TRANSACTION_MONTHS_KEY);
  expect(written.some((key) => key.startsWith(monthRowPrefix))).toBe(false);
  expect(written).not.toContain(STORAGE_KEYS.categories);
  expect(store.transactions.some((item) => item.description === 'Lunch')).toBe(true);
});

it('writes only the edited collection and reloads the newest transaction', async () => {
  await mountStore();
  expect(AsyncStorage.multiSet.mock.calls[0][0]).toHaveLength(14);
  AsyncStorage.multiSet.mockClear();
  const renders = statusRenders;
  await addExpense();
  expect(AsyncStorage.multiSet.mock.calls).toHaveLength(1);
  // The first entry of a month writes that month's row and adds the month to the index.
  expect(AsyncStorage.multiSet.mock.calls[0][0].map(([key]) => key)).toEqual([transactionMonthKey(thisMonth()), TRANSACTION_MONTHS_KEY]);
  expect(statusRenders).toBe(renders);
  await act(async () => root.unmount());
  root = undefined;
  await mountStore();
  expect(store.transactions).toHaveLength(1);
  expect(store.transactions[0].amount).toBe('25.00');
});

it('shows and dismisses toasts without rerendering record consumers or writing records', async () => {
  await mountStore();
  const renders = recordRenders;
  AsyncStorage.multiSet.mockClear();
  await act(async () => store.notify('Saved'));
  expect(status.notification.message).toBe('Saved');
  expect(recordRenders).toBe(renders);
  await act(async () => status.dismissNotification());
  expect(status.notification).toBeNull();
  expect(recordRenders).toBe(renders);
  expect(AsyncStorage.multiSet).not.toHaveBeenCalled();
});

it('persists a restored backup and a fresh reset without resurrecting old transactions', async () => {
  await mountStore();
  await addExpense();
  const backup = store.exportRecords();
  await act(async () => store.startFresh());
  expect(storedLedger()).toEqual([]);
  expect(storage.get(TRANSACTION_MONTHS_KEY)).toBe('[]');
  expect([...storage.keys()].some((key) => key.startsWith(monthRowPrefix))).toBe(false);
  expect(storage.get(STORAGE_KEYS.seededOn)).toBe('fresh');
  expect(JSON.parse(storage.get(STORAGE_KEYS.accounts))).toHaveLength(1);
  await act(async () => store.replaceRecords(backup));
  expect(storedLedger()).toHaveLength(1);
  await act(async () => root.unmount());
  root = undefined;
  await mountStore();
  expect(store.transactions).toHaveLength(1);
});

it('does not serialise unchanged histories when another record changes', async () => {
  await mountStore();
  const records = { ...store.exportRecords(), seededOn: 'fresh' };
  const serialise = vi.fn(() => []);
  records.transactions.toJSON = serialise;
  const writer = createRecordPersistence(AsyncStorage);
  await writer.save(records);
  serialise.mockClear();
  await writer.save({ ...records, tags: [{ id: 'new-tag', name: 'New' }] });
  expect(serialise).not.toHaveBeenCalled();
});

it('orders delayed saves and clears so a stale write cannot overwrite the replacement dataset', async () => {
  await mountStore();
  const records = { ...store.exportRecords(), seededOn: 'fresh' };
  let release;
  const events = [];
  const writer = createRecordPersistence({
    multiSet: vi.fn().mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }))
      .mockImplementation(async (pairs) => events.push(pairs)),
    multiRemove: async () => events.push('clear'),
  });
  const first = writer.save(records);
  const second = writer.save({ ...records, transactions: [{ id: 'latest' }] });
  const clear = writer.clear([STORAGE_KEYS.transactions]);
  const replacement = writer.save(records);
  await Promise.resolve();
  expect(events).toEqual([]);
  release();
  await Promise.all([first, second, clear, replacement]);
  expect(events[0]).toEqual([[transactionMonthKey(UNDATED_MONTH), '[{"id":"latest"}]'], [TRANSACTION_MONTHS_KEY, `["${UNDATED_MONTH}"]`]]);
  expect(events[1]).toBe('clear');
  expect(events[2]).toHaveLength(14);
});

it('retries failed collections on the next save and keeps later edits writable', async () => {
  await mountStore();
  const records = { ...store.exportRecords(), seededOn: 'fresh' };
  const multiSet = vi.fn().mockRejectedValueOnce(new Error('disk busy')).mockResolvedValue(undefined);
  const writer = createRecordPersistence({ multiSet, multiRemove: async () => undefined });
  await expect(writer.save(records)).rejects.toThrow('disk busy');
  await writer.save({ ...records, transactions: [{ id: 'latest' }] });
  expect(multiSet.mock.calls[1][0]).toHaveLength(15);
  expect(multiSet.mock.calls[1][0]).toContainEqual([transactionMonthKey(UNDATED_MONTH), '[{"id":"latest"}]']);
});

it('rewrites all collections after a partial failure even when restoring the previous records', async () => {
  await mountStore();
  const records = { ...store.exportRecords(), seededOn: 'fresh' };
  const multiSet = vi.fn().mockResolvedValue(undefined);
  const multiRemove = vi.fn().mockResolvedValue(undefined);
  const writer = createRecordPersistence({ multiSet, multiRemove });
  await writer.save(records);
  multiSet.mockRejectedValueOnce(new Error('partial native write'));
  await expect(writer.save({ ...records, transactions: [{ id: 'partial' }] })).rejects.toThrow('partial native write');
  await writer.save(records);
  expect(multiSet.mock.calls[2][0]).toHaveLength(14);
  expect(multiSet.mock.calls[2][0]).toContainEqual([TRANSACTION_MONTHS_KEY, '[]']);
  // The month row the failed write may have left behind is removed.
  expect(multiRemove).toHaveBeenCalledWith([transactionMonthKey(UNDATED_MONTH)]);
});

it('confirms legacy currency without changing numbers and persists both foreign amounts on duplicate and restart', async () => {
  await mountStore();
  await addExpense();
  const before = store.exportRecords();
  expect(store.currencySettings).toBeNull();
  await act(async () => store.setCurrencySettings('SGD'));
  expect(store.transactions).toEqual(before.transactions);
  await act(async () => store.addTransaction({ ...store.transactions[0], amount: '30.00', originalAmount: '100.00', originalCurrency: 'MYR' }));
  const id = store.transactions[0].id;
  await act(async () => store.duplicateTransaction(id));
  expect(store.transactions.filter((item) => item.originalCurrency === 'MYR')).toHaveLength(2);
  const records = store.exportRecords();
  const balances = store.balanceSnapshots;
  await act(async () => store.setCurrencySettings('SGD', 'MYR', '3.3'));
  expect(store.exportRecords().transactions).toEqual(records.transactions);
  expect(store.exportRecords().categories).toEqual(records.categories);
  expect(store.exportRecords().retirementPlan).toEqual(records.retirementPlan);
  expect(store.balanceSnapshots).toEqual(balances);
  expect(() => store.setCurrencySettings('USD')).toThrow('Account currency is fixed');
  await act(async () => root.unmount());
  root = undefined;
  await mountStore();
  expect(store.currencySettings).toMatchObject({ accountCurrency: 'SGD', reportingCurrency: 'MYR', reportingRate: '3.3' });
  expect(store.transactions.filter((item) => item.originalAmount === '100.00' && item.amount === '30.00')).toHaveLength(2);
});

it('restores modern currency meaning, asks to confirm old backups, and rejects invalid settings before replacing records', async () => {
  await mountStore();
  await addExpense();
  await act(async () => store.setCurrencySettings('USD', 'SGD', '1.3'));
  const modern = store.exportRecords();
  await act(async () => store.startFresh());
  await act(async () => store.replaceRecords(modern));
  expect(store.currencySettings.accountCurrency).toBe('USD');
  expect(JSON.parse(storage.get(STORAGE_KEYS.currencySettings))).toEqual(modern.currencySettings);
  const legacy = { ...modern };
  delete legacy.currencySettings;
  await act(async () => store.replaceRecords(legacy));
  expect(store.currencySettings).toBeNull();
  expect(store.transactions).toEqual(modern.transactions);
  await expect(store.replaceRecords({ ...modern, currencySettings: { ...modern.currencySettings, reportingRate: '0' } })).rejects.toThrow();
  expect(store.transactions).toEqual(modern.transactions);
  expect(store.currencySettings).toBeNull();
});

it('preserves salary growth and ceiling age through store reloads and restored backups', async () => {
  await mountStore();
  const plan = createMobileDemoRetirementPlan(getDeviceDateKey());
  await act(async () => store.setRetirementPlan(plan));
  const backup = JSON.parse(JSON.stringify(store.exportRecords()));
  await act(async () => root.unmount());
  root = undefined;
  await mountStore();
  expect(store.retirementPlan).toEqual(plan);
  await act(async () => store.setRetirementPlan({ ...plan, salaryGrowth: 'flat', salaryIncrement: 0 }));
  await act(async () => store.replaceRecords(backup));
  expect(store.retirementPlan).toEqual(plan);
  expect(JSON.parse(storage.get(STORAGE_KEYS.retirementPlan))).toEqual(plan);
});


it('ignores legacy backup amount ceilings after restore and reload, and clears them on save', async () => {
  await mountStore();
  const plan = { ...createMobileDemoRetirementPlan(getDeviceDateKey()), salaryCeiling: { amount: 1, basis: 'future' }, monthlyContribution: 1234, cpfBalancesSource: 'wealth', cpfBalancesEdited: true };
  const backup = { ...JSON.parse(JSON.stringify(store.exportRecords())), retirementPlan: plan };
  const encrypted = await encryptBackup({ format: BACKUP_FORMAT, exportedAt: new Date().toISOString(), app: 'mobile', records: backup }, 'test passphrase', (length) => new Uint8Array(length).fill(7));
  const restored = await decryptBackup(encrypted, 'test passphrase');
  await act(async () => store.replaceRecords(restored.records));
  await act(async () => root.unmount());
  root = undefined;
  await mountStore();
  expect(store.retirementPlan).toEqual(plan);
  const { withMobileSalaryAssumptions, salaryOutlook } = await import('./salary-plan');
  const effective = withMobileSalaryAssumptions(store.retirementPlan);
  expect(salaryOutlook(store.retirementPlan, getDeviceDateKey(), plan.retirementMonth)).toEqual(salaryOutlook(effective, getDeviceDateKey(), plan.retirementMonth));
  expect(effective.salaryCeiling).toBeUndefined();
  await act(async () => store.setRetirementPlan(store.retirementPlan));
  expect(store.retirementPlan).toEqual(effective);
  expect(JSON.parse(storage.get(STORAGE_KEYS.retirementPlan)).salaryCeiling).toBeUndefined();
  expect(store.retirementPlan.monthlyContribution).toBe(1234);
  expect(store.retirementPlan.cpfBalancesEdited).toBe(true);
  expect(store.retirementPlan.cpfBalancesSource).toBe('wealth');
});

it('leaves storage untouched when the launch read fails, then loads on retry', async () => {
  await mountStore();
  await addExpense();
  await unmountStore();
  const before = new Map(storage);
  vi.clearAllMocks();
  AsyncStorage.multiGet.mockRejectedValueOnce(new Error('Row too big to fit into CursorWindow'));
  await mountStore({ expectHydrated: false });
  expect(status.loadFailed).toBe(true);
  expect(store.hydrated).toBe(false);
  expect(store.transactions).toEqual([]);
  expect(AsyncStorage.multiSet).not.toHaveBeenCalled();
  expect(AsyncStorage.multiRemove).not.toHaveBeenCalled();
  expect(new Map(storage)).toEqual(before);
  await act(async () => status.retryLoad());
  expect(status.loadFailed).toBe(false);
  expect(store.hydrated).toBe(true);
  expect(store.transactions).toHaveLength(1);
  expect(new Map(storage)).toEqual(before);
});

it('does not hydrate or write when a month row is not valid JSON', async () => {
  await mountStore();
  await addExpense();
  await unmountStore();
  storage.set(transactionMonthKey(thisMonth()), '{not json');
  vi.clearAllMocks();
  await mountStore({ expectHydrated: false });
  expect(status.loadFailed).toBe(true);
  expect(AsyncStorage.multiSet).not.toHaveBeenCalled();
  expect(AsyncStorage.multiRemove).not.toHaveBeenCalled();
  expect(storage.get(transactionMonthKey(thisMonth()))).toBe('{not json');
});

it('moves an older single ledger row to month rows and then removes it', async () => {
  storage.set(STORAGE_KEYS.seededOn, 'fresh');
  storage.set(STORAGE_KEYS.transactions, JSON.stringify([row('a', '2026-03-05'), row('b', '2026-02-10'), row('c', '2026-03-01')]));
  await mountStore();
  expect(store.transactions.map((item) => item.id).sort()).toEqual(['a', 'b', 'c']);
  expect(JSON.parse(storage.get(TRANSACTION_MONTHS_KEY))).toEqual(['2026-03', '2026-02']);
  expect(JSON.parse(storage.get(transactionMonthKey('2026-03'))).map((item) => item.id)).toEqual(['a', 'c']);
  expect(JSON.parse(storage.get(transactionMonthKey('2026-02'))).map((item) => item.id)).toEqual(['b']);
  expect(storage.has(STORAGE_KEYS.transactions)).toBe(false);
  await unmountStore();
  vi.clearAllMocks();
  await mountStore();
  expect(store.transactions).toHaveLength(3);
  expect(writtenKeys().some((key) => key.startsWith(monthRowPrefix) || key === TRANSACTION_MONTHS_KEY)).toBe(false);
});

it('writes only the month an edit touches', async () => {
  storage.set(STORAGE_KEYS.seededOn, 'fresh');
  storage.set(STORAGE_KEYS.transactions, JSON.stringify([row('old', '2025-01-05'), row('now', getDeviceDateKey())]));
  await mountStore();
  AsyncStorage.multiSet.mockClear();
  await addExpense();
  expect(writtenKeys()).toEqual([transactionMonthKey(thisMonth())]);
  AsyncStorage.multiSet.mockClear();
  await act(async () => store.updateTransaction('old', { description: 'Renamed' }));
  expect(writtenKeys()).toEqual([transactionMonthKey('2025-01')]);
});

it('removes a month row when its last transaction is deleted', async () => {
  storage.set(STORAGE_KEYS.seededOn, 'fresh');
  storage.set(STORAGE_KEYS.transactions, JSON.stringify([row('old', '2025-01-05'), row('now', '2025-02-05')]));
  await mountStore();
  await act(async () => store.deleteTransaction('old'));
  expect(storage.has(transactionMonthKey('2025-01'))).toBe(false);
  expect(JSON.parse(storage.get(TRANSACTION_MONTHS_KEY))).toEqual(['2025-02']);
  await unmountStore();
  await mountStore();
  expect(store.transactions.map((item) => item.id)).toEqual(['now']);
});

it('saves and reloads a ten thousand transaction ledger in rows well under the Android row limit', async () => {
  await mountStore();
  const inputs = Array.from({ length: 10000 }, (_, index) => ({
    accountId: store.accounts[0].id, categoryId: null, amount: '12.34', transactionType: 'expense', tagIds: [],
    description: `Imported purchase number ${index}`,
    date: `${2024 + Math.floor((index % 24) / 12)}-${String((index % 12) + 1).padStart(2, '0')}-${String((index % 28) + 1).padStart(2, '0')}`,
  }));
  await act(async () => store.addTransactions(inputs));
  await unmountStore();
  const months = JSON.parse(storage.get(TRANSACTION_MONTHS_KEY));
  expect(months).toHaveLength(24);
  for (const month of months) expect(storage.get(transactionMonthKey(month)).length).toBeLessThan(1_000_000);
  await mountStore();
  expect(store.transactions).toHaveLength(10000);
  expect(new Set(store.transactions.map((item) => item.id)).size).toBe(10000);
});

it('clears every month row on Delete all my data', async () => {
  storage.set(STORAGE_KEYS.seededOn, 'fresh');
  storage.set(STORAGE_KEYS.transactions, JSON.stringify([row('old', '2025-01-05'), row('now', '2025-02-05')]));
  await mountStore();
  await act(async () => store.startFresh());
  expect([...storage.keys()].some((key) => key.startsWith(monthRowPrefix))).toBe(false);
  expect(storage.get(TRANSACTION_MONTHS_KEY)).toBe('[]');
  await unmountStore();
  await mountStore();
  expect(store.transactions).toEqual([]);
});

it('shows an error toast when a save fails and writes the change with the next edit', async () => {
  await mountStore();
  AsyncStorage.multiSet.mockRejectedValueOnce(new Error('database or disk is full'));
  await addExpense('1.00');
  expect(status.notification.tone).toBe('error');
  expect(storedLedger()).toEqual([]);
  await addExpense('2.00');
  expect(storedLedger().map((item) => item.amount).sort()).toEqual(['1.00', '2.00']);
});

it('moves an asset to Debts as a credit card and gives it a card in Accounts (owner, 1 Dec 2026)', async () => {
  await mountStore();
  let gold;
  await act(async () => {
    gold = store.addPosition(
      { name: 'Gold', positionKind: 'asset', positionType: 'investment', liquidityClass: 'less_liquid', restrictionType: 'none', includeInFi: true, isEmergencyFund: false, currency: 'SGD', linkedAccountId: null },
      { valueDate: getDeviceDateKey(), amount: '300.00' },
    );
  });
  await act(async () => store.movePositionKind(gold.id, 'credit_card'));
  const moved = store.positions.find((item) => item.id === gold.id);
  expect(moved).toMatchObject({ positionKind: 'liability', positionType: 'credit_card', includeInFi: false });
  const card = store.accounts.find((item) => item.id === moved.linkedAccountId);
  expect(card).toMatchObject({ type: 'credit_card', name: 'Gold' });
});

it('records a deleted account for Recent updates (owner, 1 Dec 2026)', async () => {
  await mountStore();
  let spare;
  await act(async () => { store.addAccount({ name: 'Main', type: 'bank', color: '#4f8cff', lastFour: null }); });
  await act(async () => { spare = store.addAccount({ name: 'Spare', type: 'bank', color: '#4f8cff', lastFour: null }); });
  let deleted;
  await act(async () => { deleted = store.deleteAccount(spare.id); });
  expect(deleted).toBe(true);
  expect(store.accounts.some((item) => item.id === spare.id)).toBe(false);
  expect(store.positions.find((item) => item.closedAs === 'account_deleted')).toMatchObject({ name: 'Spare', isArchived: true, linkedAccountId: null });
});
