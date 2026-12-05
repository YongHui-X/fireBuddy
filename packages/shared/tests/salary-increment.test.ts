import { describe, expect, it } from 'vitest';

import { calculateRetirement, projectCpf, projectGrossMonthlySalary, validateRetirementPlan, type RetirementPlan } from '../src/index';
import fixtures from '../fixtures/retirement.json';

const asOf = '2026-10-10';
const plan: RetirementPlan = {
  ...(fixtures.base as RetirementPlan),
  birthMonth: '1991-01', retirementMonth: '2046-01', endAge: 95,
  monthlySpending: 3000, monthlyContribution: 0, inflation: 0.03,
  pay: { grossMonthly: 4000, bonusMonths: 1 },
  cpfBalances: { oa: 60000, sa: 30000, ma: 25000, month: '2026-10' },
};

describe('annual salary increment', () => {
  it('uses inflation for old plans and treats explicit zero as flat pay', () => {
    const legacy = projectGrossMonthlySalary(plan, '2026-10', '2028-10');
    expect(legacy).toBeCloseTo(4000 * 1.03 ** 2);
    expect(projectGrossMonthlySalary({ ...plan, salaryIncrement: 0 }, '2026-10', '2028-10')).toBe(4000);
    expect(projectGrossMonthlySalary({ ...plan, salaryIncrement: 0.2 }, '2026-10', '2028-10')).toBeCloseTo(4000 * 1.2 ** 2);
    expect(projectGrossMonthlySalary({ ...plan, pay: undefined }, '2026-10', '2028-10')).toBeNull();
  });

  it('preserves the legacy CPF estimate when the new rate equals inflation', () => {
    expect(projectCpf(plan, asOf, 'frs')).toEqual(projectCpf({ ...plan, salaryIncrement: plan.inflation }, asOf, 'frs'));
  });

  it('raises CPF balances for uncapped pay, while a capped salary remains capped', () => {
    const flat = projectCpf({ ...plan, salaryIncrement: 0 }, asOf, 'frs')!;
    const growing = projectCpf({ ...plan, salaryIncrement: 0.2 }, asOf, 'frs')!;
    expect(growing.oaAtPayout).toBeGreaterThan(flat.oaAtPayout);

    const highPay = { ...plan, pay: { grossMonthly: 100000, bonusMonths: 0 } };
    expect(projectCpf({ ...highPay, salaryIncrement: 0.2 }, asOf, 'frs'))
      .toEqual(projectCpf({ ...highPay, salaryIncrement: 0 }, asOf, 'frs'));
  });

  it('does not turn salary growth into investing or change a non-CPF FIRE result', () => {
    const noCpf = { ...plan, cpfPlan: 'unknown' as const, cpfMonthlyPayout: 0 };
    const flat = calculateRetirement({ ...noCpf, salaryIncrement: 0 }, 100000, asOf);
    const growing = calculateRetirement({ ...noCpf, salaryIncrement: 0.2 }, 100000, asOf);
    expect(flat.fundingGap).toBe(growing.fundingGap);
    expect(flat.projectedPortfolio).toBe(growing.projectedPortfolio);
    expect(flat.monthlyCashFlows?.every((row) => Number(row.contribution) === 0)).toBe(true);
  });

  it('validates the annual rate while allowing zero monthly investment', () => {
    expect(validateRetirementPlan({ ...plan, salaryIncrement: 0 }, asOf)).toBeNull();
    expect(validateRetirementPlan({ ...plan, salaryIncrement: 0.31 }, asOf)).toContain('Annual salary increment');
  });
});
