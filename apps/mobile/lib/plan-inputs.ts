import { calendarMonth, monthIndex, withWealthCpfBalances, type RetirementPlan } from '@firebuddy/shared';

/** Use the planner's 25-year assumption, starting no earlier than this month. */
export function defaultLoanUntil(today: string, fromMonth?: string): string {
  const current = today.slice(0, 7);
  const start = fromMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(fromMonth) && fromMonth > current ? fromMonth : current;
  return calendarMonth(monthIndex(start) + 25 * 12);
}

/** Move an automatic end date with its start while preserving an explicitly edited end date. */
export function withLoanStart<T extends { housingFrom: string; housingUntil: string }>(draft: T, start: string, today: string): T {
  const automatic = !draft.housingUntil || draft.housingUntil === defaultLoanUntil(today, draft.housingFrom);
  return { ...draft, housingFrom: start, housingUntil: automatic ? defaultLoanUntil(today, start) : draft.housingUntil };
}

/** Mobile-only plan metadata keeps manual CPF edits separate from Wealth records. */
export type MobileRetirementPlan = RetirementPlan & { cpfBalancesEdited?: boolean };
export type CpfBalanceKey = 'oa' | 'sa' | 'ma';
export type CpfBalanceDraft = Record<CpfBalanceKey, string>;

/** Follow Wealth until the person edits the plan's CPF figures. */
export function withMobileCpfBalances(...args: Parameters<typeof withWealthCpfBalances>): RetirementPlan {
  return (args[0] as MobileRetirementPlan).cpfBalancesEdited ? args[0] : withWealthCpfBalances(...args);
}

/** Capture all visible balances on the first edit, so later edits never revert to Wealth values. */
export function editCpfBalance<T extends CpfBalanceDraft>(draft: T, visible: CpfBalanceDraft, key: CpfBalanceKey, value: string): T & { cpfBalancesEdited: true } {
  return { ...draft, ...visible, [key]: value, cpfBalancesEdited: true };
}
