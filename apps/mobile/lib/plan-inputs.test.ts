import { describe, expect, it } from 'vitest';
import { createDemoRetirementPlan } from '@firebuddy/shared';
import { defaultLoanUntil, withLoanStart, editCpfBalance, withMobileCpfBalances, type MobileRetirementPlan } from './plan-inputs';

describe('loan end defaults', () => {
  it('starts in the future for empty, past and future loan starts', () => {
    expect(defaultLoanUntil('2026-10-28')).toBe('2051-10');
    expect(defaultLoanUntil('2026-10-28', '1990-01')).toBe('2051-10');
    expect(defaultLoanUntil('2026-10-28', '2030-06')).toBe('2055-06');
  });
  it('moves automatic dates while keeping user entered loan ends', () => {
    const draft = { housingFrom: '2026-10', housingUntil: '2051-10' };
    expect(withLoanStart(draft, '2030-06', '2026-10-28').housingUntil).toBe('2055-06');
    expect(withLoanStart({ ...draft, housingUntil: '2040-01' }, '2030-06', '2026-10-28').housingUntil).toBe('2040-01');
  });
});


describe('editable plan CPF balances', () => {
  const positions = [{ id: 'oa', positionType: 'cpf' as const, positionKind: 'asset' as const, isArchived: false, cpfAccount: 'oa' as const }];
  const latest = new Map([['oa', { amount: '50000' }]]);
  const today = '2026-10-28';
  const plan: MobileRetirementPlan = { ...createDemoRetirementPlan(today), cpfBalancesSource: 'wealth', cpfBalances: { oa: 12345, sa: 20000, ma: 30000, month: '2026-10' } };

  it('follows Wealth until edited and respects edits after JSON restoration', () => {
    expect(withMobileCpfBalances(plan, positions, latest, today).cpfBalances?.oa).toBe(50000);
    const edited = JSON.parse(JSON.stringify({ ...plan, cpfBalancesEdited: true }));
    expect(withMobileCpfBalances(edited, positions, latest, today).cpfBalances).toEqual(plan.cpfBalances);
    expect(withMobileCpfBalances(edited, positions, new Map([['oa', { amount: '60000' }]]), today).cpfBalances?.oa).toBe(12345);
    expect(latest.get('oa')?.amount).toBe('50000');
  });

  it('captures visible balances on edit, retains other fields and permits explicit zero', () => {
    const initial = { oa: '', sa: '', ma: '', cpfSource: 'wealth' };
    const first = editCpfBalance(initial, { oa: '50000', sa: '20000', ma: '30000' }, 'oa', '0');
    expect(first).toEqual({ oa: '0', sa: '20000', ma: '30000', cpfSource: 'wealth', cpfBalancesEdited: true });
    expect(editCpfBalance(first, first, 'ma', '35000')).toMatchObject({ oa: '0', sa: '20000', ma: '35000' });
    expect(initial.oa).toBe('');
  });
});
