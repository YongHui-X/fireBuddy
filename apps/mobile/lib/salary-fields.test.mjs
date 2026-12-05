// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { createDemoRetirementPlan } from '@firebuddy/shared';
import { salaryDraftFrom } from './salary-plan';
import { SalaryFields } from '../components/fire/SalaryFields';

const controls = vi.hoisted(() => ({ fields: new Map(), sheet: null }));
vi.mock('react-native', () => ({
  View: ({ children }) => React.createElement('div', null, children),
  StyleSheet: { create: (styles) => styles },
  Platform: { OS: 'ios', select: (value) => value.ios ?? value.default },
}));
vi.mock('../components/ui/ActionSheet', () => ({ ActionSheet: (props) => { controls.sheet = props; return null; } }));
vi.mock('../components/ui/Text', () => ({ AppText: ({ children }) => React.createElement('span', null, children) }));
vi.mock('../components/ui/TextField', () => ({
  TextField: (props) => { controls.fields.set(props.label, props); return React.createElement('span', { 'data-label': props.label }, props.value, props.help); },
  SelectField: (props) => { controls.fields.set(props.label, props); return React.createElement('span', { 'data-label': props.label }, props.value, props.help); },
}));

let root;
let container;
const initial = salaryDraftFrom(createDemoRetirementPlan('2026-10-28'));

/** Exercise the real controlled fields and picker callbacks with native controls replaced. */
function Form() {
  const [value, setValue] = useState(initial);
  return React.createElement(SalaryFields, { value, inflation: '3', error: () => undefined, onChange: (updates) => setValue((current) => ({ ...current, ...updates })) });
}

async function mount() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  root = createRoot(container);
  await act(async () => root.render(React.createElement(Form)));
}

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  controls.fields.clear();
  controls.sheet = null;
  vi.unstubAllGlobals();
});

it('starts with matching inflation and keeps unchanged salary available', async () => {
  await mount();
  expect(container.textContent).toContain('Match inflation');
  expect(container.textContent).toContain('3% a year');
  expect(container.querySelector('[data-label="Annual salary increment (%)"]')).toBeNull();
  await act(async () => controls.fields.get('Salary growth').onPress());
  expect(controls.sheet.open).toBe(true);
  await act(async () => controls.sheet.actions.find((item) => item.label === 'Keep salary unchanged').onSelect());
  expect(controls.sheet.open).toBe(false);
  expect(container.textContent).toContain('Keep salary unchanged');
  expect(container.querySelector('[data-label="Annual salary increment (%)"]')).toBeNull();
});

it('edits custom growth and ceiling age without assuming a missing increase', async () => {
  await mount();
  await act(async () => controls.fields.get('Salary growth').onPress());
  await act(async () => controls.sheet.actions.find((item) => item.label === 'Custom increase').onSelect());
  expect(controls.fields.get('Annual salary increment (%)').value).toBe('');
  await act(async () => controls.fields.get('Annual salary increment (%)').onChangeText('3'));
  expect(container.querySelector('[data-label="Monthly salary ceiling (SGD)"]')).toBeNull();
  expect(container.querySelector('[data-label="Ceiling expressed in"]')).toBeNull();
  await act(async () => controls.fields.get('Predicted income ceiling at age').onChangeText('50'));
  expect(controls.fields.get('Predicted income ceiling at age').value).toBe('50');
  await act(async () => controls.fields.get('Salary growth').onPress());
  await act(async () => controls.sheet.actions.find((item) => item.label === 'Keep salary unchanged').onSelect());
  expect(container.querySelector('[data-label="Monthly salary ceiling (SGD)"]')).toBeNull();
});
