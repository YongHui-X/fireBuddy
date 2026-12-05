// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { PositionEditSheet } from '../components/wealth/WealthSheets';

const form = vi.hoisted(() => ({ fields: new Map() }));
vi.mock('react-native', () => ({
  View: ({ children }) => React.createElement('div', null, children),
  StyleSheet: { create: (value) => value },
  Platform: { OS: 'ios', select: (value) => value.ios ?? value.default },
}));
vi.mock('./fire-buddy-store', () => ({ useFireBuddy: () => ({
  accounts: [{ id: 'bank', name: 'Bank', type: 'bank' }], positions: [], updateAccount: vi.fn(),
}) }));
vi.mock('./privacy', () => ({ usePrivacy: () => ({ currency: 'SGD', money: (value) => `S$${value}` }) }));
vi.mock('./user-profile', () => ({ useRegion: () => ({ isSingapore: true }) }));
vi.mock('../components/accounts/AccountSheet', () => ({ AccountSheet: () => null }));
vi.mock('../components/wealth/position-icons', () => ({ positionIcon: () => () => null }));
vi.mock('lucide-react-native', () => ({ EllipsisVertical: () => null }));
vi.mock('../components/ui/IconButton', () => ({ IconButton: () => null }));
vi.mock('../components/ui/ActionSheet', () => ({ ActionSheet: () => null }));
vi.mock('../components/ui/BottomSheet', () => ({ BottomSheet: ({ children, footer }) => React.createElement('div', null, children, footer) }));
vi.mock('../components/ui/Button', () => ({ Button: ({ label, onPress }) => React.createElement('button', { onClick: onPress }, label) }));
vi.mock('../components/ui/ConfirmDialog', () => ({ ConfirmDialog: ({ open, confirmLabel, onConfirm }) => (open ? React.createElement('button', { onClick: onConfirm }, confirmLabel) : null) }));
vi.mock('../components/ui/DateField', () => ({ DateField: () => null }));
vi.mock('../components/ui/InfoButton', () => ({ InfoButton: () => null }));
vi.mock('../components/ui/MonthYearField', () => ({ MonthYearField: () => null }));
vi.mock('../components/ui/SegmentedControl', () => ({ SegmentedControl: () => null }));
vi.mock('../components/ui/Text', () => ({ AppText: ({ children }) => React.createElement('span', null, children) }));
vi.mock('../components/ui/TextField', () => ({
  SelectField: () => null,
  TextField: (props) => { form.fields.set(props.label, props); return React.createElement('span', null, props.value); },
}));
vi.mock('../components/ui/ToggleRow', () => ({ ToggleRow: () => null }));

let root;
let container;
const onSave = vi.fn();
const onClose = vi.fn();
const position = {
  id: 'account-balance:bank', name: 'Bank', linkedAccountId: 'bank', positionKind: 'asset',
  positionType: 'cash', includeInFi: false, isEmergencyFund: false, restrictionType: 'none', liquidityClass: 'liquid',
};

/** Render the real form while replacing native controls with inspectable test controls. */
async function mount(latestAmount = null) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(React.createElement(PositionEditSheet, { position, latestAmount, latestDate: null, onSave, onClose })));
}

/** Press a button by its label, such as Save changes and then Save in the pop up. */
async function press(label) {
  const button = [...container.querySelectorAll('button')].find((item) => item.textContent === label);
  if (!button) throw new Error(`No ${label} button`);
  await act(async () => button.click());
}

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  form.fields.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('requires a current balance before saving an unvalued account and accepts an explicit zero', async () => {
  await mount();
  expect(form.fields.get('Current balance (SGD)').value).toBe('');
  await press('Save changes');
  expect(onSave).not.toHaveBeenCalled();
  expect(container.textContent).toContain('Add current balance');
  await act(async () => form.fields.get('Current balance (SGD)').onChangeText('0'));
  await press('Save changes');
  // The "Save changes?" pop up asks first (owner, 29 Nov 2026).
  expect(onSave).not.toHaveBeenCalled();
  await press('Save');
  expect(onSave.mock.calls[0][2].amount).toBe('0.00');
  expect(onClose).toHaveBeenCalledOnce();
});

it('retains an entered bank overdraft sign with a keyboard that can enter it', async () => {
  await mount();
  expect(form.fields.get('Current balance (SGD)').keyboardType).toBe('default');
  await act(async () => form.fields.get('Current balance (SGD)').onChangeText('-200.25'));
  await press('Save changes');
  await press('Save');
  expect(onSave.mock.calls[0][2].amount).toBe('-200.25');
});
