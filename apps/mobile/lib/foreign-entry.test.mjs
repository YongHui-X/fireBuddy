// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { draftToCreateInput, buildExpenseSeries } from '@firebuddy/shared';
import { ForeignAmountFields } from '../components/transactions/ForeignAmountFields';
import { useTransactionAmount } from '../hooks/use-transaction-amount';
import { getExchangeRate } from './exchange-rates';

const controls = vi.hoisted(() => ({ actions: [], fields: {} }));
vi.mock('./exchange-rates', () => ({ getExchangeRate: vi.fn() }));
vi.mock('../components/ui/TextField', () => ({ SelectField: (props) => { controls.fields[props.label] = props; return null; } }));
vi.mock('../components/ui/ActionSheet', () => ({ ActionSheet: (props) => { controls.actions = props.actions; return null; } }));

let root;
let draft;
let entry;
let changeDraft;
const initial = { transactionType: 'expense', amount: '', categoryId: '', accountId: 'cash', date: '2026-10-26', description: '', tagIds: [], accountCurrency: 'SGD' };

/** Mount the real conversion hook with the normal draft and currency control. */
function Entry({ value = initial, sourceKey = '' }) {
  const [current, setCurrent] = useState(value);
  draft = current;
  changeDraft = setCurrent;
  entry = useTransactionAmount(current, 'SGD', setCurrent, sourceKey);
  return React.createElement(ForeignAmountFields, { draft: current, currency: 'SGD', onChange: setCurrent });
}

async function mount(value = initial) {
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(React.createElement(Entry, { value })));
}

async function pick(code) {
  await act(async () => controls.actions.find((item) => item.key === code).onSelect());
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  controls.fields = {};
  getExchangeRate.mockReset().mockResolvedValue({ from: 'MYR', to: 'SGD', rate: '0.31289', date: '2026-10-26', cached: false });
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it.each(['expense', 'income'])('records 15 MYR %s with one entered amount and an estimated SGD total', async (transactionType) => {
  await mount({ ...initial, transactionType });
  await act(async () => entry.changeAmount('15'));
  await pick('MYR');
  expect(entry.value).toBe('15');
  expect(entry.currency).toBe('MYR');
  expect(entry.equivalent).toBe('4.69');
  const input = draftToCreateInput(entry.resolvedDraft);
  expect(input).toMatchObject({ amount: '4.69', originalAmount: '15.00', originalCurrency: 'MYR', transactionType });
  expect(Object.keys(controls.fields)).toEqual(['Currency']);
  if (transactionType === 'expense') {
    const series = buildExpenseSeries([{ ...input, id: 'saved', userId: 'local', createdAt: '', updatedAt: '' }], 'month', { startDate: '2026-10-01', endDate: '2026-10-31' });
    expect(series.reduce((sum, point) => sum + point.expenses, 0)).toBeCloseTo(4.69);
  }
});

it('reuses the saved original amount and exact equivalent while editing without a lookup', async () => {
  await mount({ ...initial, amount: '4.70', originalAmount: '15.00', originalCurrency: 'MYR' });
  expect(entry.value).toBe('15.00');
  expect(entry.equivalent).toBe('4.70');
  await act(async () => changeDraft((value) => ({ ...value, description: 'Edited' })));
  await pick('MYR');
  expect(draftToCreateInput(entry.resolvedDraft)).toMatchObject({ amount: '4.70', originalAmount: '15.00', description: 'Edited' });
  expect(getExchangeRate).not.toHaveBeenCalled();
  await act(async () => entry.changeAmount('30'));
  expect(entry.equivalent).toBe('9.40');
});

it('preserves the typed number when switching back to SGD and clears foreign metadata', async () => {
  await mount();
  await act(async () => entry.changeAmount('42.50'));
  await pick('MYR');
  await pick('SGD');
  expect(entry.value).toBe('42.50');
  expect(draftToCreateInput(entry.resolvedDraft)).toMatchObject({ amount: '42.50', originalAmount: null, originalCurrency: null });
});

it('ignores an older currency response after a newer choice', async () => {
  let resolveMyr;
  getExchangeRate.mockImplementationOnce(() => new Promise((resolve) => { resolveMyr = resolve; }))
    .mockResolvedValueOnce({ rate: '1.3', date: '2026-10-26' });
  await mount({ ...initial, amount: '15' });
  await pick('MYR');
  expect(entry.loading).toBe(true);
  await pick('USD');
  expect(entry.equivalent).toBe('19.50');
  await act(async () => resolveMyr({ rate: '0.31' }));
  expect(entry.currency).toBe('USD');
  expect(entry.equivalent).toBe('19.50');
});

it('keeps the entered amount after an offline failure and converts after retry', async () => {
  getExchangeRate.mockRejectedValueOnce(new Error('Exchange estimate unavailable. Retry.'));
  await mount({ ...initial, amount: '15' });
  await pick('MYR');
  expect(entry.value).toBe('15');
  expect(entry.resolvedDraft.amount).toBe('');
  expect(entry.error).toContain('unavailable');
  expect(entry.equivalent).toBeNull();
  await act(async () => entry.retry());
  expect(entry.equivalent).toBe('4.69');
});

it('keeps ordinary SGD entry offline and respects zero-decimal foreign currencies', async () => {
  await mount();
  await act(async () => entry.changeAmount('15.50'));
  expect(entry.resolvedDraft.amount).toBe('15.50');
  expect(getExchangeRate).not.toHaveBeenCalled();
  getExchangeRate.mockResolvedValue({ rate: '0.01' });
  await pick('JPY');
  await act(async () => entry.changeAmount('100.75'));
  expect(entry.value).toBe('100');
  expect(entry.equivalent).toBe('1.00');
});

it('loads a saved foreign record arriving after the form mounts without dropping its amount', async () => {
  await mount();
  await act(async () => changeDraft({ ...initial, amount: '4.70', originalAmount: '15.00', originalCurrency: 'MYR' }));
  expect(entry.value).toBe('15.00');
  expect(entry.equivalent).toBe('4.70');
  expect(getExchangeRate).not.toHaveBeenCalled();
});
