// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { YearField } from '../components/ui/YearField';
import { CpfBalanceFields } from '../components/fire/CpfBalanceFields';
import { editCpfBalance, defaultLoanUntil } from './plan-inputs';

const controls = vi.hoisted(() => ({ field: null, fields: new Map() }));
vi.mock('../components/ui/TextField', () => ({ TextField: (props) => {
  controls.field = props;
  controls.fields.set(props.label, props);
  return React.createElement('span', null, props.label, props.value, props.placeholder);
} }));
let root;
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

/** Exercise the same default and controlled year input used for Loan until. */
function LoanField() {
  const [value, setValue] = useState(defaultLoanUntil('2026-10-28'));
  return React.createElement(YearField, { label: 'Loan until', value, onChange: setValue, placeholder: 'e.g. 2051' });
}

it('shows a future loan end as an editable input value rather than the birth-year placeholder', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(React.createElement(LoanField)));
  expect(controls.field.value).toBe('2051');
  expect(controls.field.placeholder).toBe('e.g. 2051');
  await act(async () => controls.field.onChangeText('2040'));
  expect(controls.field.value).toBe('2040');
});


/** Model Wealth-prefilled controls without writing any Wealth records. */
function CpfFields() {
  const [value, setValue] = useState({ oa: '50000', sa: '20000', ma: '30000' });
  return React.createElement(CpfBalanceFields, { value, currency: 'SGD', fromWealth: true, error: () => undefined,
    onChange: (key, text) => setValue((current) => editCpfBalance(current, current, key, text)) });
}

it('lets Wealth-prefilled OA, SA and MA be edited with their existing labels', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(React.createElement(CpfFields)));
  for (const [label, amount] of [['OA (SGD)', '0'], ['SA (SGD)', '21000'], ['MA (SGD)', '31000']]) {
    expect(controls.fields.get(label).editable).not.toBe(false);
    await act(async () => controls.fields.get(label).onChangeText(amount));
    expect(controls.fields.get(label).value.replaceAll(',', '')).toBe(amount);
  }
  expect(controls.fields.get('OA (SGD)').value).toBe('0');
});
