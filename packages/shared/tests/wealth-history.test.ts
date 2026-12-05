import { describe, expect, it } from 'vitest';

import { canMovePositionKind, createDemoWealth, latestSnapshotByPosition, movedPositionKindChanges, moveTargetTypes, recentWealthHistory, withTransferredValues, type WealthPosition, type WealthPositionSnapshot } from '../src/index';

const position = (id: string, extra: Partial<WealthPosition> = {}): WealthPosition => ({
  id, userId: 'u', name: id, positionKind: 'liability', positionType: 'credit_card', liquidityClass: 'less_liquid',
  restrictionType: 'none', includeInFi: false, isEmergencyFund: false, currency: 'SGD',
  interestRate: null, monthlyPayment: null, nextPaymentDate: null, originalPrincipal: null,
  isArchived: false, archivedAt: null, latestSnapshot: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  ...extra,
});
const snapshot = (id: string, positionId: string, valueDate: string, amount: string): WealthPositionSnapshot => ({
  id, userId: 'u', wealthPositionId: positionId, valueDate, amount, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
});
// Midday local time, so the local date key is the same in any time zone the tests run in.
const archivedOn = (date: string) => new Date(`${date}T12:00:00`).toISOString();

describe('recentWealthHistory', () => {
  it('lists archived positions and closed cards by when they closed, above values saved earlier', () => {
    const entries = recentWealthHistory(
      [snapshot('s1', 'card', '2026-11-28', '300.00'), snapshot('s2', 'gold', '2026-11-20', '500.00')],
      [],
      10,
      [
        position('card', { isArchived: true, archivedAt: archivedOn('2026-11-28'), closedAs: 'card_deleted' }),
        position('gold', { positionKind: 'asset', positionType: 'other', isArchived: true, archivedAt: archivedOn('2026-11-21') }),
        position('open'),
      ],
    );
    expect(entries.map((item) => [item.kind, item.positionId, item.date])).toEqual([
      ['card_deleted', 'card', '2026-11-28'],
      ['archived', 'gold', '2026-11-21'],
      ['value', 'card', '2026-11-28'],
      ['value', 'gold', '2026-11-20'],
    ]);
  });

  it('puts an account deleted today above a contribution saved earlier with a later date (owner, 1 Dec 2026)', () => {
    const contribution = { id: 'c1', userId: 'u', wealthPositionId: 'brokerage', contributionDate: '2026-12-05', amount: '500.00', createdAt: '2026-11-30T09:00:00Z', updatedAt: '2026-11-30T09:00:00Z' };
    const entries = recentWealthHistory([], [contribution as never], 10, [
      position('dbs', { positionKind: 'asset', positionType: 'cash', isArchived: true, archivedAt: archivedOn('2026-12-01'), closedAs: 'account_deleted' }),
    ]);
    expect(entries.map((item) => [item.kind, item.positionId])).toEqual([['account_deleted', 'dbs'], ['contribution', 'brokerage']]);
  });

  it('lists an added account or card with no amount, by when it was added (owner, 1 Dec 2026)', () => {
    const entries = recentWealthHistory([snapshot('s1', 'gold', '2026-11-30', '5.00')], [], 10, [], [
      { id: 'dbs', type: 'bank', createdAt: archivedOn('2026-12-01') },
      { id: 'visa', type: 'credit_card', createdAt: archivedOn('2026-11-15') },
    ]);
    expect(entries.map((item) => [item.kind, item.positionId, item.date, item.amount])).toEqual([
      ['account_added', 'dbs', '2026-12-01', ''],
      ['card_added', 'visa', '2026-11-15', ''],
      ['value', 'gold', '2026-11-30', '5.00'],
    ]);
  });

  it('lists a deleted account as Account deleted', () => {
    const entries = recentWealthHistory([], [], 10, [
      position('dbs', { positionKind: 'asset', positionType: 'cash', isArchived: true, archivedAt: archivedOn('2026-12-01'), closedAs: 'account_deleted' }),
    ]);
    expect(entries.map((item) => [item.kind, item.positionId, item.date])).toEqual([['account_deleted', 'dbs', '2026-12-01']]);
  });

  it('keeps the old behaviour when no positions are passed', () => {
    const entries = recentWealthHistory([snapshot('s1', 'a', '2026-11-01', '1.00')], [], 10);
    expect(entries).toHaveLength(1);
    expect(entries[0].kind).toBe('value');
  });
});

describe('moving an item between assets and debts', () => {
  it('moves every item except a card', () => {
    expect(canMovePositionKind(position('a', { linkedAccountId: null, positionType: 'other' }))).toBe(true);
    expect(canMovePositionKind(position('b', { positionKind: 'asset', positionType: 'cash', linkedAccountId: 'acct' }))).toBe(true);
    expect(canMovePositionKind(position('c', { positionKind: 'asset', positionType: 'cpf' }))).toBe(true);
    expect(canMovePositionKind(position('d', { linkedAccountId: 'card' }))).toBe(false);
  });

  it('turns an asset into an "Other" debt without FI or emergency fund flags', () => {
    expect(movedPositionKindChanges({ positionKind: 'asset' })).toMatchObject({
      positionKind: 'liability', positionType: 'other', includeInFi: false, isEmergencyFund: false, retirementAccount: null, cpfAccount: null,
    });
  });

  it('turns a debt into an "Other" asset and clears its loan terms', () => {
    expect(movedPositionKindChanges({ positionKind: 'liability' })).toMatchObject({
      positionKind: 'asset', positionType: 'other', interestRate: null, monthlyPayment: null, nextPaymentDate: null, originalPrincipal: null, payoffTargetMonth: null,
    });
  });

  it('offers types for the new side, including a card but never CPF', () => {
    expect(moveTargetTypes('asset')).toEqual(['mortgage', 'loan', 'credit_card', 'other']);
    expect(moveTargetTypes('liability')).toEqual(['cash', 'investment', 'property', 'other']);
  });

  it('takes the type picked in the pop up, and falls back to Other for one that does not fit', () => {
    expect(movedPositionKindChanges({ positionKind: 'asset' }, 'loan')).toMatchObject({ positionKind: 'liability', positionType: 'loan', liquidityClass: 'less_liquid' });
    expect(movedPositionKindChanges({ positionKind: 'liability' }, 'cash')).toMatchObject({ positionKind: 'asset', positionType: 'cash', liquidityClass: 'liquid' });
    expect(movedPositionKindChanges({ positionKind: 'asset' }, 'credit_card')).toMatchObject({ positionKind: 'liability', positionType: 'credit_card', liquidityClass: 'liquid' });
    expect(movedPositionKindChanges({ positionKind: 'liability' }, 'credit_card')).toMatchObject({ positionType: 'other' });
    expect(movedPositionKindChanges({ positionKind: 'liability' }, 'cpf')).toMatchObject({ positionType: 'other' });
  });
});

describe('transfers to and from Wealth items', () => {
  const stamp = (day: string) => `2026-11-${day}T09:00:00.000Z`;
  const invest = position('invest', { positionKind: 'asset', positionType: 'investment' });
  const loan = position('loan', { positionKind: 'liability', positionType: 'other' });
  const entered = [
    { ...snapshot('s1', 'invest', '2026-11-10', '1000.00'), updatedAt: stamp('10') },
    { ...snapshot('s2', 'loan', '2026-11-10', '500.00'), updatedAt: stamp('10') },
  ];
  const move = (extra: object) => ({ amount: '200.00', date: '2026-11-20', createdAt: stamp('20'), ...extra });
  const value = (list: readonly WealthPositionSnapshot[], id: string) => latestSnapshotByPosition(list, '2026-11-29').get(id)?.amount;

  it('adds money moved into an asset and pays down a debt', () => {
    const result = withTransferredValues([invest, loan], entered, entered, [move({ toPositionId: 'invest' }), move({ toPositionId: 'loan' })], '2026-11-29');
    expect(value(result, 'invest')).toBe('1200.00');
    expect(value(result, 'loan')).toBe('300.00');
  });

  it('takes money moved out of an asset and adds it to a debt drawn on', () => {
    const result = withTransferredValues([invest, loan], entered, entered, [move({ fromPositionId: 'invest' }), move({ fromPositionId: 'loan' })], '2026-11-29');
    expect(value(result, 'invest')).toBe('800.00');
    expect(value(result, 'loan')).toBe('700.00');
  });

  it('ignores transfers already inside the entered value, and never shows a debt below zero', () => {
    const early = move({ toPositionId: 'invest', date: '2026-11-05', createdAt: stamp('05') });
    const overpaid = move({ toPositionId: 'loan', amount: '900.00' });
    const result = withTransferredValues([invest, loan], entered, entered, [early, overpaid], '2026-11-29');
    expect(value(result, 'invest')).toBe('1000.00');
    expect(value(result, 'loan')).toBe('0.00');
  });
});

describe('demo wealth dates', () => {
  it('never dates a value or contribution after today, even early in the month (owner, 1 Dec 2026)', () => {
    for (const today of ['2026-12-01', '2026-12-04', '2026-12-05', '2026-12-31']) {
      const demo = createDemoWealth(today);
      expect(demo.contributions.every((item) => item.contributionDate <= today)).toBe(true);
      expect(demo.snapshots.every((item) => item.valueDate <= today)).toBe(true);
    }
  });
});
