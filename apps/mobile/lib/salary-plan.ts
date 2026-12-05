import { calendarMonth, createDemoRetirementPlan, employeeCpfNow, monthIndex, projectGrossMonthlySalary, toTodaysMoney, type RetirementPlan } from '@firebuddy/shared';

export type SalaryGrowth = NonNullable<RetirementPlan['salaryGrowth']>;
export type SalarySettings = Pick<RetirementPlan, 'salaryGrowth' | 'salaryIncrement' | 'salaryCeiling' | 'salaryRaisesStopAge'>;
export interface SalaryDraft {
  salaryGrowth: SalaryGrowth;
  salaryIncrement: string;
  salaryRaisesStopAge: string;
}

export const SALARY_GROWTH_OPTIONS: readonly { value: SalaryGrowth; label: string }[] = [
  { value: 'flat', label: 'Keep salary unchanged' },
  { value: 'inflation', label: 'Match inflation' },
  { value: 'custom', label: 'Custom increase' },
];

/** Default to inflation while preserving saved choices and legacy rates; ignore retired amount ceilings. */
export function withMobileSalaryAssumptions(plan: RetirementPlan): RetirementPlan {
  return { ...plan, salaryCeiling: undefined, salaryGrowth: plan.salaryGrowth ?? (plan.salaryIncrement === undefined ? 'inflation' : plan.salaryIncrement > 0 ? 'custom' : 'flat') };
}

/** Seed form controls with the mobile default or the saved salary choice. */
export function salaryDraftFrom(plan: RetirementPlan): SalaryDraft {
  const effective = withMobileSalaryAssumptions(plan);
  return {
    salaryGrowth: effective.salaryGrowth!,
    salaryIncrement: plan.salaryIncrement === undefined ? '' : String(Number((plan.salaryIncrement * 100).toFixed(6))),
    salaryRaisesStopAge: plan.salaryRaisesStopAge === undefined ? '' : String(plan.salaryRaisesStopAge),
  };
}

/** Serialize the explicit choice; incomplete custom rates remain invalid until supplied. */
export function salarySettingsFromDraft(draft: SalaryDraft): SalarySettings {
  const growing = draft.salaryGrowth !== 'flat';
  return {
    salaryGrowth: draft.salaryGrowth,
    salaryIncrement: draft.salaryGrowth === 'flat' ? 0 : draft.salaryGrowth === 'custom'
      ? (draft.salaryIncrement.trim() ? Number(draft.salaryIncrement) / 100 : NaN) : undefined,
    salaryCeiling: undefined,
    salaryRaisesStopAge: growing && draft.salaryRaisesStopAge.trim() ? Number(draft.salaryRaisesStopAge) : undefined,
  };
}

/** Show one projected salary in both future currency and today's purchasing power. */
export function salaryOutlook(plan: RetirementPlan, asOf: string, targetMonth: string) {
  if (!Number.isFinite(plan.inflation) || plan.inflation < 0 || plan.inflation > 0.2) return null;
  const future = projectGrossMonthlySalary(withMobileSalaryAssumptions(plan), asOf, targetMonth);
  return future === null ? null : { future, today: toTodaysMoney(future, targetMonth, asOf, plan.inflation) };
}

export interface IncomeOutlook {
  /** Pay today: gross per month, after the employee's CPF (gross outside Singapore), and a year incl. bonus. */
  now: { gross: number; takeHome: number; yearly: number; bonusMonths: number; age: number };
  /** Monthly pay in the last month worked before `fireMonth`, in that month's dollars and today's; `age` is the age work stops. */
  atFire: { month: string; actual: number; today: number; age: number };
  /** Monthly investing as a share of today's take-home pay; null without take-home pay. */
  investShare: number | null;
  /** One point a year from now to the last working month (plus the ceiling month), in actual dollars, for the chart. */
  series: { month: string; value: number }[];
  /** The predicted income ceiling: when raises stop before FIRE and the pay then. Null when pay is flat or keeps rising. */
  raisesStop: { month: string; age: number; value: number } | null;
  /** False when pay at FIRE is the same as now, so a chart would only draw a flat line. */
  growing: boolean;
}

/**
 * The planner's Income outlook (PRD 6.6.1, 23): pay now against pay in the last working month
 * before `fireMonth` (the hero's date), on the same salary path as the CPF projection. Today's
 * money uses the planner's base, the end of last month (`fireTodaysMoney`), so it agrees with every
 * other today's $ figure. Display only: pay never moves the FIRE date. Null without positive pay.
 */
export function incomeOutlook(plan: RetirementPlan, effectiveDate: string, fireMonth: string, { isSingapore }: { isSingapore: boolean }): IncomeOutlook | null {
  if (!plan.pay || !(plan.pay.grossMonthly > 0)) return null;
  if (!Number.isFinite(plan.inflation) || plan.inflation < 0 || plan.inflation > 0.2) return null;
  const effective = withMobileSalaryAssumptions(plan);
  const start = monthIndex(effectiveDate);
  // Pay stops when work does: the CPF projection counts months before the stop month only.
  const last = Math.max(start, monthIndex(fireMonth) - 1);
  const lastMonth = calendarMonth(last);
  const actual = projectGrossMonthlySalary(effective, effectiveDate, lastMonth);
  if (actual === null) return null;
  const series: { month: string; value: number }[] = [];
  for (let index = start; index < last; index += 12) {
    const month = calendarMonth(index);
    series.push({ month, value: projectGrossMonthlySalary(effective, effectiveDate, month) ?? plan.pay.grossMonthly });
  }
  series.push({ month: lastMonth, value: actual });
  const birth = monthIndex(plan.birthMonth);
  const stopAge = effective.salaryGrowth === 'flat' ? undefined : effective.salaryRaisesStopAge;
  const stopIndex = stopAge === undefined ? null : birth + stopAge * 12;
  const raisesStop = stopIndex !== null && stopAge !== undefined && stopIndex > start && stopIndex < last
    ? { month: calendarMonth(stopIndex), age: stopAge, value: projectGrossMonthlySalary(effective, effectiveDate, calendarMonth(stopIndex)) ?? actual }
    : null;
  // The line bends exactly at the ceiling, so the chart's marker sits on it.
  if (raisesStop && !series.some((point) => point.month === raisesStop.month)) {
    series.push({ month: raisesStop.month, value: raisesStop.value });
    series.sort((a, b) => monthIndex(a.month) - monthIndex(b.month));
  }
  const gross = plan.pay.grossMonthly;
  // CPF comes off pay only in Singapore, and never for a non-resident (inside employeeCpfNow).
  const takeHome = gross - (isSingapore ? employeeCpfNow(effective, effectiveDate) : 0);
  return {
    now: { gross, takeHome, yearly: gross * (12 + plan.pay.bonusMonths), bonusMonths: plan.pay.bonusMonths, age: Math.floor((start - birth) / 12) },
    atFire: { month: lastMonth, actual, today: toTodaysMoney(actual, lastMonth, calendarMonth(start - 1), plan.inflation), age: Math.floor((monthIndex(fireMonth) - birth) / 12) },
    investShare: takeHome > 0 ? plan.monthlyContribution / takeHome : null,
    series,
    raisesStop,
    growing: actual - gross >= 0.5,
  };
}

/** The mobile demo visibly plateaus instead of relying on an implicit inflation fallback. */
export function createMobileDemoRetirementPlan(today: string): RetirementPlan {
  return {
    ...createDemoRetirementPlan(today),
    salaryGrowth: 'custom', salaryIncrement: 0.03,
    salaryCeiling: undefined, salaryRaisesStopAge: 50,
  };
}
