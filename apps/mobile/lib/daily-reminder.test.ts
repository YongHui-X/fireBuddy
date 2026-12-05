import { beforeEach, describe, expect, it, vi } from 'vitest';
import { planReminders, REMINDER_HOUR } from '@firebuddy/shared';

const runtime = vi.hoisted(() => ({ platform: 'android', expoGo: true, environment: 'bare' }));
vi.mock('expo', () => ({ isRunningInExpoGo: () => runtime.expoGo }));
vi.mock('expo-constants', () => ({
  default: { get executionEnvironment() { return runtime.environment; } },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
}));
vi.mock('react-native', () => ({ Platform: { get OS() { return runtime.platform; } }, AppState: {} }));
vi.mock('./fire-buddy-store', () => ({ useFireBuddy: vi.fn() }));
vi.mock('./user-profile', () => ({ useUserProfile: vi.fn() }));

describe('reminder runtime support', () => {
  beforeEach(() => {
    vi.resetModules();
    Object.assign(runtime, { platform: 'android', expoGo: true, environment: 'bare' });
  });

  it('never loads notifications in Expo Go even when constants report bare', async () => {
    const reminder = await import('./daily-reminder');
    expect(reminder.remindersSupported).toBe(false);
    expect(await reminder.requestReminderPermission()).toBe(false);
    await expect(reminder.syncReminders(false, false)).resolves.toBeUndefined();
    await expect(reminder.syncReminders(true, false)).resolves.toBeUndefined();
  });

  it('retains the store client guard when the Expo Go marker is absent', async () => {
    Object.assign(runtime, { expoGo: false, environment: 'storeClient' });
    const reminder = await import('./daily-reminder');
    expect(reminder.remindersSupported).toBe(false);
    await expect(reminder.syncReminders(true, false)).resolves.toBeUndefined();
  });

  it('keeps reminders available in Android and iOS native builds', async () => {
    runtime.expoGo = false;
    expect((await import('./daily-reminder')).remindersSupported).toBe(true);
    vi.resetModules();
    runtime.platform = 'ios';
    expect((await import('./daily-reminder')).remindersSupported).toBe(true);
  });

  it('never loads notifications on web', async () => {
    Object.assign(runtime, { platform: 'web', expoGo: false });
    const reminder = await import('./daily-reminder');
    expect(reminder.remindersSupported).toBe(false);
    expect(await reminder.requestReminderPermission()).toBe(false);
    await expect(reminder.syncReminders(true, false)).resolves.toBeUndefined();
  });
});

describe('9 pm local reminder schedule', () => {
  it('starts with today before 9 pm when nothing was logged', () => {
    expect(REMINDER_HOUR).toBe(21);
    expect(planReminders({ todayKey: '2026-10-17', minutesNow: 20 * 60, loggedToday: false, days: 2 }).map((item) => item.dateKey))
      .toEqual(['2026-10-17', '2026-10-18']);
  });

  it('skips today after a transaction or after 9 pm', () => {
    expect(planReminders({ todayKey: '2026-10-17', minutesNow: 20 * 60, loggedToday: true, days: 1 })[0].dateKey).toBe('2026-10-18');
    expect(planReminders({ todayKey: '2026-10-17', minutesNow: 21 * 60, loggedToday: false, days: 1 })[0].dateKey).toBe('2026-10-18');
  });
});
