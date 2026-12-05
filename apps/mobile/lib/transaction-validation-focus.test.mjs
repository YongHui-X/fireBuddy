// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTransactionValidationFocus } from '../hooks/use-transaction-validation-focus';

const native = vi.hoisted(() => ({ dismiss: vi.fn(), announce: vi.fn() }));
vi.mock('react-native', () => ({ Keyboard: { dismiss: native.dismiss }, AccessibilityInfo: { announceForAccessibility: native.announce } }));

let root;
let fields;
let callbacks;
let frameId;
const scrollTo = vi.fn();
const focus = vi.fn();
const layout = (y) => ({ nativeEvent: { layout: { x: 0, y, width: 320, height: 60 } } });

function Probe() {
  fields = useTransactionValidationFocus();
  return null;
}

/** Simulate the two render frames used to wait for validation and dropdown layout. */
function flushFrames() {
  for (let frame = 0; frame < 2; frame += 1) {
    for (const [id, callback] of [...callbacks]) {
      callbacks.delete(id);
      callback(0);
    }
  }
}

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  callbacks = new Map();
  frameId = 0;
  vi.stubGlobal('requestAnimationFrame', (callback) => { callbacks.set(++frameId, callback); return frameId; });
  vi.stubGlobal('cancelAnimationFrame', (id) => callbacks.delete(id));
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(React.createElement(Probe)));
  fields.scrollRef.current = { scrollTo };
  fields.amountInputRef.current = { focus };
  fields.onFormLayout(layout(20));
  fields.onAmountLayout(layout(60));
  fields.onAccountLayout(layout(180));
  fields.onCategoryLayout(layout(320));
});

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it('returns from Save to Amount first when all three required fields are empty', () => {
  expect(fields.revealFirstError({ amount: 'Enter an amount.', accountId: 'Select an account.', categoryId: 'Pick a category.' })).toBe('amount');
  expect(scrollTo).not.toHaveBeenCalled();
  flushFrames();
  expect(scrollTo).toHaveBeenCalledWith({ y: 64, animated: true });
  expect(focus).toHaveBeenCalledOnce();
  expect(native.dismiss).not.toHaveBeenCalled();
  expect(native.announce).toHaveBeenCalledWith('Enter an amount.');
});

it('returns to the account selector before Category when both selections are missing', () => {
  expect(fields.revealFirstError({ accountId: 'Select an account.', categoryId: 'Pick a category.' })).toBe('accountId');
  flushFrames();
  expect(scrollTo).toHaveBeenCalledWith({ y: 184, animated: true });
  expect(native.dismiss).toHaveBeenCalledOnce();
  expect(focus).not.toHaveBeenCalled();
  expect(native.announce).toHaveBeenCalledWith('Select an account.');
});

it('returns to Category after Amount and Account are filled', () => {
  expect(fields.revealFirstError({ categoryId: 'Pick a category.' })).toBe('categoryId');
  flushFrames();
  expect(scrollTo).toHaveBeenCalledWith({ y: 324, animated: true });
  expect(native.dismiss).toHaveBeenCalledOnce();
  expect(focus).not.toHaveBeenCalled();
  expect(native.announce).toHaveBeenCalledWith('Pick a category.');
});

it('uses the updated layout after validation text changes the field positions', () => {
  fields.revealFirstError({ accountId: 'Select an account.' });
  fields.onAccountLayout(layout(220));
  flushFrames();
  expect(scrollTo).toHaveBeenCalledWith({ y: 224, animated: true });
});

it('cancels an older redirect when another Save attempt targets the other field', () => {
  fields.revealFirstError({ amount: 'Enter an amount.' });
  fields.revealFirstError({ accountId: 'Select an account.' });
  flushFrames();
  expect(scrollTo).toHaveBeenCalledOnce();
  expect(scrollTo).toHaveBeenCalledWith({ y: 184, animated: true });
  expect(focus).not.toHaveBeenCalled();
});

it('does not move the form when there are no required-field errors', () => {
  expect(fields.revealFirstError({})).toBeNull();
  flushFrames();
  expect(scrollTo).not.toHaveBeenCalled();
  expect(focus).not.toHaveBeenCalled();
});

it('cancels a pending redirect when the form is unmounted', async () => {
  fields.revealFirstError({ amount: 'Enter an amount.' });
  await act(async () => root.unmount());
  root = null;
  flushFrames();
  expect(scrollTo).not.toHaveBeenCalled();
  expect(focus).not.toHaveBeenCalled();
});
