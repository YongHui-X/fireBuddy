// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { FireBuddyStoreProvider, useFireBuddy } from './fire-buddy-store';
import { PrivacyProvider, usePrivacy } from './privacy';
import { UserProfileProvider, useRegion, useUserProfile } from './user-profile';

const storage = vi.hoisted(() => new Map());
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {
  getItem: vi.fn(async (key) => storage.get(key) ?? null),
  multiGet: vi.fn(async (keys) => keys.map((key) => [key, storage.get(key) ?? null])),
  multiSet: vi.fn(async (pairs) => pairs.forEach(([key, value]) => storage.set(key, value))),
  setItem: vi.fn(async (key, value) => storage.set(key, value)),
} }));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));

let root;
let store;
let privacy;
let profile;
let region;

function Probe() {
  store = useFireBuddy();
  privacy = usePrivacy();
  profile = useUserProfile();
  region = useRegion();
  return null;
}

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  vi.unstubAllGlobals();
  storage.clear();
});

it('keeps account and original formatters separate from reports, including hidden mode and country changes', async () => {
  vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(React.createElement(FireBuddyStoreProvider, null, React.createElement(UserProfileProvider, null, React.createElement(PrivacyProvider, null, React.createElement(Probe))))));
  await act(async () => store.setCurrencySettings('SGD', 'MYR', '3.3'));
  expect(privacy.money('30')).toBe('S$30.00');
  expect(privacy.reportMoney('30')).toBe('RM99.00');
  expect(privacy.reportSignedMoney('-30')).toBe('−RM99.00');
  expect(privacy.originalMoney('100', 'MYR')).toBe('RM100.00');
  expect(privacy.reportNotice).toContain('estimates in MYR');
  expect(region.currency).toBe('SGD');
  await act(async () => profile.setRegion('US', 'USD'));
  expect(region.country).toBe('US');
  expect(region.currency).toBe('SGD');
  expect(privacy.money('30')).toBe('S$30.00');
  await act(async () => privacy.toggle());
  expect(privacy.money('30')).not.toContain('30');
  expect(privacy.originalMoney('100', 'MYR')).not.toContain('100');
  expect(privacy.reportMoney('30')).not.toContain('99');
  expect(privacy.reportSignedMoney('-30')).not.toContain('99');
  expect(privacy.percent(0.33)).not.toContain('33');
  await act(async () => { privacy.toggle(); store.setCurrencySettings('SGD'); });
  expect(privacy.reportMoney('30')).toBe('S$30.00');
  expect(privacy.reportNotice).toBeNull();
});
