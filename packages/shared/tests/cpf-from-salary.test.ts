import { describe, expect, it } from 'vitest';

import {
  CPF_SALARY_ID_PREFIX,
  cpfContributionsSince,
  cpfSalaryAdditions,
  formatCompactNumber,
  HOME_TYPES,
  latestSnapshotByPosition,
  typicalHomePrice,
  withCpfFromSalary,
  type WealthPosition,
  type WealthPositionSnapshot,
} from '../src/index';

const plan = {
  residency: 'citizen' as const,
  prSinceYear: undefined,
  birthMonth: '1996-06',
  retirementMonth: '2046-06',
  pay: { grossMonthly: 3000, bonusMonths: 0 },
};
const total = (value: { oa: number; sa: number; ma: number }) => value.oa + value.sa + value.ma;

describe('cpfContributionsSince (PRD 6.4.2)', () => {
  it('adds one month of CPF on S$3,000 at age 30, split by the 2026 allocation', () => {
    const result = cpfContributionsSince(plan, '2026-11-25', '2026-12-03');
    expect(result.months).toBe(1);
    expect(total(result)).toBeCloseTo(1110, 2);
    expect(result.ma).toBeCloseTo(3000 * 0.37 * 0.2162, 2);
    expect(result.sa).toBeCloseTo(3000 * 0.37 * 0.1621, 2);
    expect(result.oa).toBeCloseTo(1110 - 3000 * 0.37 * (0.2162 + 0.1621), 2);
  });

  it('adds nothing until the balance month has ended', () => {
    expect(cpfContributionsSince(plan, '2026-11-25', '2026-11-30')).toEqual({ oa: 0, sa: 0, ma: 0, months: 0 });
  });

  it('caps pay at the S$8,000 ceiling', () => {
    const result = cpfContributionsSince({ ...plan, pay: { grossMonthly: 10000, bonusMonths: 0 } }, '2026-11-01', '2026-12-01');
    expect(total(result)).toBeCloseTo(8000 * 0.37, 2);
  });

  it('gives a foreigner or a plan without pay nothing', () => {
    expect(total(cpfContributionsSince({ ...plan, residency: 'foreigner' }, '2026-01-01', '2026-12-01'))).toBe(0);
    expect(total(cpfContributionsSince({ ...plan, pay: undefined }, '2026-01-01', '2026-12-01'))).toBe(0);
  });

  it('stops at the stop-work month', () => {
    expect(cpfContributionsSince({ ...plan, retirementMonth: '2027-01' }, '2026-11-01', '2027-06-01').months).toBe(2);
  });

  it('adds the bonus in December', () => {
    const result = cpfContributionsSince({ ...plan, pay: { grossMonthly: 3000, bonusMonths: 1 } }, '2026-12-01', '2027-01-05');
    expect(total(result)).toBeCloseTo(2220, 2);
  });
});

const stamp = '2026-10-15T00:00:00.000Z';
const cpfOa: WealthPosition = {
  id: 'oa', userId: 'u', name: 'CPF OA', positionKind: 'asset', positionType: 'cpf', cpfAccount: 'oa',
  liquidityClass: 'restricted', restrictionType: 'cpf', includeInFi: false, isEmergencyFund: false, currency: 'SGD',
  interestRate: null, monthlyPayment: null, nextPaymentDate: null, originalPrincipal: null, linkedAccountId: null,
  isArchived: false, archivedAt: null, latestSnapshot: null, createdAt: stamp, updatedAt: stamp,
};
const entered: WealthPositionSnapshot = { id: 's1', userId: 'u', wealthPositionId: 'oa', valueDate: '2026-10-15', amount: '10000.00', createdAt: stamp, updatedAt: stamp };

describe('withCpfFromSalary', () => {
  it('adds two months of OA to the entered balance, dated today', () => {
    const oaShare = 1110 - 3000 * 0.37 * (0.2162 + 0.1621);
    const expected = (10000 + Math.round(oaShare * 2 * 100) / 100).toFixed(2);
    const result = withCpfFromSalary([cpfOa], [entered], plan, '2026-12-02');
    const computed = result.find((item) => item.id === `${CPF_SALARY_ID_PREFIX}oa`);
    expect(computed?.valueDate).toBe('2026-12-02');
    expect(computed?.amount).toBe(expected);
    expect(latestSnapshotByPosition(result, '2026-12-02').get('oa')?.amount).toBe(expected);
    expect(cpfSalaryAdditions([cpfOa], [entered], plan, '2026-12-02').get('oa')).toMatchObject({ since: '2026-10-15', months: 2 });
  });

  it('leaves the snapshots alone without a plan, an account tag, or when archived', () => {
    const snapshots = [entered];
    expect(withCpfFromSalary([cpfOa], snapshots, null, '2026-12-02')).toBe(snapshots);
    expect(withCpfFromSalary([{ ...cpfOa, cpfAccount: undefined }], snapshots, plan, '2026-12-02')).toBe(snapshots);
    expect(withCpfFromSalary([{ ...cpfOa, isArchived: true }], snapshots, plan, '2026-12-02')).toBe(snapshots);
  });

  it('does not count its own computed value as a new starting balance', () => {
    const once = withCpfFromSalary([cpfOa], [entered], plan, '2026-12-02');
    expect(withCpfFromSalary([cpfOa], once, plan, '2026-12-02').filter((item) => item.id.startsWith(CPF_SALARY_ID_PREFIX)).at(-1)?.amount)
      .toBe(once.at(-1)?.amount);
  });
});

describe('formatCompactNumber', () => {
  it.each([[0, '0'], [950, '950'], [1000, '1k'], [250000, '250k'], [500000, '500k'], [1000000, '1M'], [1200000, '1.2M'], [999999, '1M'], [-500000, '500k'], [Number.NaN, '0']])('%s reads %s', (value, text) => {
    expect(formatCompactNumber(value)).toBe(text);
  });
});

describe('home types', () => {
  it('uses the middle of a range and keeps one figure as it is', () => {
    expect(typicalHomePrice({ low: 302000, high: 810000 })).toBe(556000);
    expect(typicalHomePrice({ low: 630000, high: 630000 })).toBe(630000);
    expect(new Set(HOME_TYPES.map((item) => item.id)).size).toBe(6);
  });
});
