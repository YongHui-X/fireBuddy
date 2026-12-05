// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { AccountDropdown } from '../components/transactions/AccountDropdown';

vi.mock('react-native', () => ({
  View: ({ children }) => React.createElement('div', null, children),
  ScrollView: ({ children }) => React.createElement('div', { role: 'radiogroup' }, children),
  Pressable: ({ children, onPress, accessibilityRole, accessibilityLabel, accessibilityState }) => React.createElement('button', { onClick: onPress, role: accessibilityRole, 'aria-label': accessibilityLabel, 'aria-expanded': accessibilityState?.expanded, 'aria-checked': accessibilityState?.checked }, children),
  StyleSheet: { create: (styles) => styles, hairlineWidth: 1 },
}));
vi.mock('lucide-react-native', () => ({
  Check: () => null,
  ChevronDown: ({ testID }) => React.createElement('span', { 'data-testid': testID }),
  ChevronUp: ({ testID }) => React.createElement('span', { 'data-testid': testID }),
  Plus: () => null,
  Wallet: () => null,
}));
vi.mock('../components/accounts/AccountSheet', () => ({ accountTypeIcons: { cash: () => null, credit_card: () => null } }));
vi.mock('../components/ui/Text', () => ({ AppText: ({ children }) => React.createElement('span', null, children) }));
vi.mock('../components/ui/TextField', () => ({ FieldFrame: ({ children, error }) => React.createElement('div', null, children, error) }));
vi.mock('./theme', () => ({ useTheme: () => ({ theme: {} }) }));

let root;
let container;
const onAdd = vi.fn();
const accounts = [{ id: 'cash', name: 'Cash', type: 'cash' }, { id: 'card', name: 'My long credit card account name', type: 'credit_card', lastFour: '1234' }];

/** Exercise the inline control's real expand, select and close cycle. */
function Form() {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  return React.createElement(AccountDropdown, { accounts, value, open, onToggle: () => setOpen(!open), onSelect: (id) => { setValue(id); setOpen(false); }, onAdd });
}

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  vi.unstubAllGlobals();
  onAdd.mockClear();
});

it('expands below the field, selects an account and collapses without a dialog', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(React.createElement(Form)));
  expect(container.textContent).toContain('Choose account');
  expect(container.querySelector('[data-testid="account-chevron-down"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="account-chevron-up"]')).toBeNull();
  expect(container.querySelector('[role="radiogroup"]')).toBeNull();
  await act(async () => container.querySelector('[aria-label="Account"]').click());
  expect(container.querySelector('[role="radiogroup"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="account-chevron-up"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="account-chevron-down"]')).toBeNull();
  expect(container.querySelector('[aria-label="Account"]').getAttribute('aria-expanded')).toBe('true');
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  const options = container.querySelectorAll('[role="radio"]');
  expect(options).toHaveLength(2);
  expect(container.querySelectorAll('button')[3].textContent).toContain('Add account');
  await act(async () => options[1].click());
  expect(container.querySelector('[aria-label="Account"]').textContent).toContain(accounts[1].name);
  expect(container.querySelector('[role="radiogroup"]')).toBeNull();
  expect(container.querySelector('[data-testid="account-chevron-down"]')).not.toBeNull();
  await act(async () => container.querySelector('[aria-label="Account"]').click());
  expect(container.querySelector('[aria-checked="true"]').getAttribute('aria-label')).toBe(accounts[1].name);
  expect(container.querySelector('[data-testid="account-chevron-up"]')).not.toBeNull();
  await act(async () => container.querySelector('[aria-label="Account"]').click());
  expect(container.querySelector('[role="radiogroup"]')).toBeNull();
  expect(container.querySelector('[data-testid="account-chevron-down"]')).not.toBeNull();
  await act(async () => container.querySelector('[aria-label="Account"]').click());
  await act(async () => container.querySelector('[aria-label="Add account"]').click());
  expect(onAdd).toHaveBeenCalledOnce();
});
