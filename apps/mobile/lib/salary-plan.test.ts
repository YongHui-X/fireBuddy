import { describe, expect, it } from 'vitest';
import { createDemoRetirementPlan, createDemoTransactions, createDemoWealth, employeeCpfNow, projectCpf, projectGrossMonthlySalary, validateRetirementPlan, type RetirementPlan } from '@firebuddy/shared';
import { createMobileDemoRetirementPlan, incomeOutlook, salaryDraftFrom, salaryOutlook, salarySettingsFromDraft, withMobileSalaryAssumptions } from './salary-plan';
import { refreshDemoSlices } from './demo-refresh';

const today = '2026-01-01';
const base: RetirementPlan = {
  ...createDemoRetirementPlan(today), birthMonth: '1991-01', retirementMonth: '2046-01',
  pay: { grossMonthly: 4000, bonusMonths: 1 }, salaryGrowth: 'flat',
};

describe('explicit mobile salary assumptions', () => {
  it('defaults absent settings to inflation while retaining saved choices and legacy rates', () => {
    const legacy = createDemoRetirementPlan(today);
    expect(salaryDraftFrom(legacy).salaryGrowth).toBe('inflation');
    expect(salaryOutlook(legacy, today, '2046-01')?.future).toBeCloseTo(6500 * 1.03 ** 20);
    expect(salaryOutlook(legacy, today, '2046-01')?.today).toBeCloseTo(6500);
    expect(salaryDraftFrom(base).salaryGrowth).toBe('flat');
    expect(withMobileSalaryAssumptions({ ...legacy, salaryGrowth: 'custom', salaryIncrement: 0.04 }).salaryGrowth).toBe('custom');
    expect(withMobileSalaryAssumptions({ ...legacy, salaryIncrement: 0.04 }).salaryGrowth).toBe('custom');
    expect(withMobileSalaryAssumptions({ ...legacy, salaryIncrement: 0 }).salaryGrowth).toBe('flat');
    expect(legacy.salaryGrowth).toBeUndefined(); // Reading a backup does not rewrite it.
    expect(projectGrossMonthlySalary(legacy, today, '2028-01')).toBeCloseTo(6500 * 1.03 ** 2); // Paused web behavior.
  });

  it('separates flat future pay from purchasing power and makes inflation growth explicit', () => {
    expect(salaryOutlook(base, today, '2036-01')).toEqual({ future: 4000, today: 4000 / 1.03 ** 10 });
    const inflation = salaryOutlook({ ...base, salaryGrowth: 'inflation' }, today, '2036-01')!;
    expect(inflation.future).toBeCloseTo(4000 * 1.03 ** 10);
    expect(inflation.today).toBeCloseTo(4000);
    expect(salaryOutlook({ ...base, salaryGrowth: 'custom', salaryIncrement: 0 }, today, '2036-01')?.future).toBe(4000);
    expect(salaryOutlook({ ...base, pay: undefined }, today, '2036-01')).toBeNull();
  });

  it('ignores old amount ceilings on mobile while retaining shared support', () => {
    const growing = { ...base, salaryGrowth: 'custom' as const, salaryIncrement: 0.1 };
    for (const basis of ['today', 'future'] as const) {
      for (const amount of [3000, 5000]) {
        const old = { ...growing, salaryCeiling: { amount, basis } };
        expect(salaryOutlook(old, today, '2036-01')).toEqual(salaryOutlook(growing, today, '2036-01'));
        expect(projectCpf(withMobileSalaryAssumptions(old), today, 'frs')).toEqual(projectCpf(growing, today, 'frs'));
        expect(old.salaryCeiling).toEqual({ amount, basis });
      }
    }
    expect(projectGrossMonthlySalary({ ...growing, salaryCeiling: { amount: 5000, basis: 'future' } }, today, '2036-01')).toBe(5000);
  });

  it('freezes nominal salary at the selected age, including a past stopping age', () => {
    const growing = { ...base, salaryGrowth: 'custom' as const, salaryIncrement: 0.1, salaryRaisesStopAge: 37 };
    const atStop = salaryOutlook(growing, today, '2028-01')!.future;
    expect(atStop).toBeCloseTo(4000 * 1.1 ** 2);
    expect(salaryOutlook(growing, today, '2046-01')!.future).toBe(atStop);
    expect(salaryOutlook({ ...growing, salaryRaisesStopAge: 34 }, today, '2046-01')!.future).toBe(4000);
    const capped = { ...growing, salaryCeiling: { amount: 4100, basis: 'today' as const } };
    expect(salaryOutlook(capped, today, '2046-01')!.future).toBeCloseTo(4000 * 1.1 ** 2);
    expect(salaryOutlook({ ...growing, salaryGrowth: 'inflation' }, today, '2046-01')!.future).toBeCloseTo(4000 * 1.03 ** 2);
  });

  it('ignores amount ceilings and respects the ceiling age for CPF contributions', () => {
    const flatCpf = projectCpf(base, today, 'frs');
    const growing = { ...base, salaryGrowth: 'custom' as const, salaryIncrement: 0.1 };
    expect(projectCpf(withMobileSalaryAssumptions({ ...growing, salaryCeiling: { amount: 4000, basis: 'future' } }), today, 'frs')).toEqual(projectCpf(growing, today, 'frs'));
    expect(projectCpf({ ...growing, salaryRaisesStopAge: 35 }, today, 'frs')).toEqual(flatCpf);
    expect(projectCpf(growing, today, 'frs')!.oaAtPayout).toBeGreaterThan(flatCpf!.oaAtPayout);
  });

  it('uses one salary path for both displayed values and CPF across the ceiling age', () => {
    for (const salaryGrowth of ['flat', 'inflation', 'custom'] as const) {
      const plan = withMobileSalaryAssumptions({ ...base, salaryGrowth, salaryIncrement: 0.05, salaryRaisesStopAge: 37, salaryCeiling: { amount: 1, basis: 'future' } });
      for (const month of ['2027-01', '2028-01', '2030-01']) {
        const outlook = salaryOutlook(plan, today, month)!;
        expect(outlook.future).toBe(projectGrossMonthlySalary(plan, today, month));
        expect(outlook.today).toBeCloseTo(outlook.future / 1.03 ** (Number(month.slice(0, 4)) - 2026));
      }
      expect(salaryOutlook(plan, today, '2030-01')!.future).toBe(salaryOutlook(plan, today, '2028-01')!.future);
    }
  });

  it('round-trips the choices through JSON backups and rejects incomplete or invalid limits', () => {
    const draft = { ...salaryDraftFrom(base), salaryGrowth: 'custom' as const, salaryIncrement: '3', salaryRaisesStopAge: '50' };
    const saved = JSON.parse(JSON.stringify({ ...base, ...salarySettingsFromDraft(draft) }));
    expect(salaryDraftFrom(saved)).toEqual(draft);
    expect(validateRetirementPlan(saved, today)).toBeNull();
    expect(validateRetirementPlan({ ...base, ...salarySettingsFromDraft({ ...draft, salaryIncrement: '' }) }, today)).toContain('Annual salary increment');
    expect(validateRetirementPlan({ ...saved, salaryCeiling: { amount: 3000, basis: 'future' } }, today)).toContain('Salary ceiling');
    expect(validateRetirementPlan({ ...saved, salaryRaisesStopAge: 50.5 }, today)).toContain('income ceiling age');
    expect(validateRetirementPlan({ ...saved, salaryRaisesStopAge: 101 }, today)).toContain('income ceiling age');
    expect(salarySettingsFromDraft({ ...draft, salaryGrowth: 'flat' })).toMatchObject({ salaryIncrement: 0, salaryCeiling: undefined, salaryRaisesStopAge: undefined });
  });

  it('seeds and refreshes the demo with growth until age 50 while preserving edited demo plans', () => {
    const demo = createMobileDemoRetirementPlan(today);
    expect(demo).toMatchObject({ salaryGrowth: 'custom', salaryIncrement: 0.03, salaryCeiling: undefined, salaryRaisesStopAge: 50 });
    expect(salaryOutlook(demo, today, demo.retirementMonth)?.future).toBeGreaterThan(9000);
    const wealth = createDemoWealth(today);
    const records = { ...wealth, transactions: createDemoTransactions(today), retirementPlan: createDemoRetirementPlan(today) };
    expect(refreshDemoSlices(records, today, '2026-01-28').retirementPlan).toEqual(demo);
    const next = refreshDemoSlices(records, today, '2026-02-01');
    expect(next.retirementPlan).toEqual(createMobileDemoRetirementPlan('2026-02-01'));
    const oldDemo = { ...demo, salaryCeiling: { amount: 9000, basis: 'future' as const } };
    expect(refreshDemoSlices({ ...records, retirementPlan: oldDemo }, today, '2026-01-28').retirementPlan).toEqual(demo);
    expect(refreshDemoSlices({ ...records, retirementPlan: oldDemo }, today, '2026-02-01').retirementPlan).toEqual(createMobileDemoRetirementPlan('2026-02-01'));
    const editedOldDemo = { ...oldDemo, salaryIncrement: 0.04 };
    expect(refreshDemoSlices({ ...records, retirementPlan: editedOldDemo }, today, '2026-02-01').retirementPlan).toEqual(editedOldDemo);
    const edited = { ...records, retirementPlan: { ...records.retirementPlan, monthlyContribution: 1234 } };
    expect(refreshDemoSlices(edited, today, '2026-01-28').retirementPlan).toEqual(edited.retirementPlan);
    expect(refreshDemoSlices(edited, today, '2026-02-01').retirementPlan).toEqual(edited.retirementPlan);
  });
});

describe('Income outlook', () => {
  const plan: RetirementPlan = { ...base, monthlyContribution: 1000, inflation: 0.03 };
  const sg = { isSingapore: true };

  it('reads pay in the last working month and prices it from the planner base month', () => {
    const outlook = incomeOutlook({ ...plan, salaryGrowth: 'inflation' }, today, '2036-01', sg)!;
    expect(outlook.atFire.month).toBe('2035-12');
    expect(outlook.atFire.actual).toBeCloseTo(4000 * 1.03 ** (119 / 12));
    // Today's money from the end of last month, like fireTodaysMoney: 120 months to 2035-12.
    expect(outlook.atFire.today).toBeCloseTo(outlook.atFire.actual / 1.03 ** 10);
    expect(outlook.growing).toBe(true);
  });

  it('keeps flat pay flat and marks it as not growing', () => {
    const outlook = incomeOutlook(plan, today, '2036-01', sg)!;
    expect(outlook.atFire.actual).toBe(4000);
    expect(outlook.atFire.today).toBeCloseTo(4000 / 1.03 ** 10);
    expect(outlook.growing).toBe(false);
    expect(outlook.raisesStop).toBeNull();
  });

  it('uses a custom raise and marks where raises stop before FIRE', () => {
    const outlook = incomeOutlook({ ...plan, salaryGrowth: 'custom', salaryIncrement: 0.05, salaryRaisesStopAge: 40 }, today, '2046-01', sg)!;
    expect(outlook.raisesStop).toEqual({ month: '2031-01', age: 40, value: expect.closeTo(4000 * 1.05 ** 5) });
    expect(outlook.atFire.actual).toBeCloseTo(4000 * 1.05 ** 5);
    // The ceiling month is a point on the line, so the chart bends there; ages label both ends.
    expect(outlook.series.find((point) => point.month === '2031-01')?.value).toBeCloseTo(4000 * 1.05 ** 5);
    expect(outlook.series.map((point) => point.month)).toEqual([...outlook.series.map((point) => point.month)].sort());
    expect([outlook.now.age, outlook.atFire.age]).toEqual([35, 55]);
    expect(outlook.series[0]).toEqual({ month: '2026-01', value: 4000 });
    expect(outlook.series.at(-1)).toEqual({ month: '2045-12', value: outlook.atFire.actual });
    // A stop age at or after FIRE never shows a marker.
    expect(incomeOutlook({ ...plan, salaryGrowth: 'custom', salaryIncrement: 0.05, salaryRaisesStopAge: 60 }, today, '2046-01', sg)!.raisesStop).toBeNull();
  });

  it('shows take-home after CPF in Singapore only, yearly income with bonus and the investing share', () => {
    const outlook = incomeOutlook(plan, today, '2036-01', sg)!;
    const cpf = employeeCpfNow(plan, today);
    expect(cpf).toBeGreaterThan(0);
    expect(outlook.now).toEqual({ gross: 4000, takeHome: 4000 - cpf, yearly: 4000 * 13, bonusMonths: 1, age: 35 });
    expect(outlook.investShare).toBeCloseTo(1000 / (4000 - cpf));
    const general = incomeOutlook(plan, today, '2036-01', { isSingapore: false })!;
    expect(general.now.takeHome).toBe(4000);
    expect(general.investShare).toBeCloseTo(0.25);
  });

  it('is hidden without positive pay or with invalid inflation', () => {
    expect(incomeOutlook({ ...plan, pay: undefined }, today, '2036-01', sg)).toBeNull();
    expect(incomeOutlook({ ...plan, pay: { grossMonthly: 0, bonusMonths: 0 } }, today, '2036-01', sg)).toBeNull();
    expect(incomeOutlook({ ...plan, inflation: Number.NaN }, today, '2036-01', sg)).toBeNull();
  });
});
