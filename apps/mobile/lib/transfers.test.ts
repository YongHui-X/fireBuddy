import { withLinkedBalances, latestSnapshotByPosition, type Account, type WealthPosition } from '@firebuddy/shared';
import { describe, expect, it } from 'vitest';

import { cardDebtPositions } from './card-debt';
import { editSummaryLines } from './edit-summary';
import { filterAccountTransfers, transferAccounts, transferCashMoves, transferChoices, transferCsvRows, transferEndFields, transferError, transferSideId, type AccountTransfer } from './transfers';

const stamp = '2026-11-05T00:00:00.000Z';
const account = (id: string, type: Account['type'], extra: Partial<Account> = {}): Account => ({
  id, userId: 'u', name: id.toUpperCase(), type, color: '#000', lastFour: null, isDefault: false, createdAt: stamp, updatedAt: stamp, ...extra,
});
const transfer: AccountTransfer = { id: 't1', fromAccountId: 'a', toAccountId: 'b', amount: '200.00', date: '2026-11-05', createdAt: stamp, updatedAt: stamp };

describe('account transfers (PRD 6.4.2)', () => {
  it('moves money out of one account and into the other', () => {
    const [out, into] = transferCashMoves([transfer]);
    expect(out).toMatchObject({ accountId: 'a', transactionType: 'expense', amount: '200.00', date: '2026-11-05' });
    expect(into).toMatchObject({ accountId: 'b', transactionType: 'income', amount: '200.00', date: '2026-11-05' });
  });

  it('checks the accounts, amount and date', () => {
    expect(transferError('a', 'a', 10, '2026-11-05', '2026-11-25')).toBe('Choose two different places.');
    expect(transferError('a', 'b', 0, '2026-11-05', '2026-11-25')).not.toBeNull();
    expect(transferError('a', 'b', 10, '2026-12-01', '2026-11-25')).not.toBeNull();
    expect(transferError('a', 'b', 10, '2026-11-05', '2026-11-25')).toBeNull();
  });

  it('stays out of income and expense filters and matches either account', () => {
    expect(filterAccountTransfers([transfer], { transactionType: 'expense' } as never, () => '')).toEqual([]);
    expect(filterAccountTransfers([transfer], { accountId: 'b' } as never, () => '')).toHaveLength(1);
    expect(filterAccountTransfers([transfer], { monthKey: '2026-10' } as never, () => '')).toEqual([]);
  });

  it('offers only active cash and bank accounts', () => {
    const list = transferAccounts([account('a', 'cash'), account('b', 'bank'), account('c', 'credit_card'), account('d', 'bank', { archivedAt: stamp })]);
    expect(list.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('exports as a negative transfer row', () => {
    const [row] = transferCsvRows([transfer], (id) => id);
    expect(row.split(',')[2]).toBe('transfer');
    expect(row.split(',')[4]).toBe('-200.00');
  });

  it('lowers a linked balance on the sending account', () => {
    const cash: WealthPosition = {
      id: 'p', userId: 'u', name: 'A', positionKind: 'asset', positionType: 'cash', liquidityClass: 'liquid', restrictionType: 'none',
      includeInFi: false, isEmergencyFund: false, currency: 'SGD', interestRate: null, monthlyPayment: null, nextPaymentDate: null,
      originalPrincipal: null, linkedAccountId: 'a', isArchived: false, archivedAt: null, latestSnapshot: null, createdAt: stamp, updatedAt: stamp,
    };
    const snapshots = withLinkedBalances([cash], [{ id: 's', userId: 'u', wealthPositionId: 'p', valueDate: '2026-11-01', amount: '1000.00', createdAt: stamp, updatedAt: stamp }], transferCashMoves([transfer]), '2026-11-25');
    expect(latestSnapshotByPosition(snapshots, '2026-11-25').get('p')?.amount).toBe('800.00');
  });

  it('never shows an archived card as a debt', () => {
    const cards = cardDebtPositions([account('c1', 'credit_card'), account('c2', 'credit_card', { archivedAt: stamp })], []);
    expect(cards.map((item) => item.linkedAccountId)).toEqual(['c1']);
  });
});

describe('transfers with Wealth items (owner, 29 Nov 2026)', () => {
  const item = (id: string, extra: Partial<WealthPosition> = {}) => ({
    id, userId: 'u', name: id, positionKind: 'asset', positionType: 'investment', liquidityClass: 'less_liquid', restrictionType: 'none',
    includeInFi: true, isEmergencyFund: false, currency: 'SGD', interestRate: null, monthlyPayment: null, nextPaymentDate: null, originalPrincipal: null,
    isArchived: false, archivedAt: null, latestSnapshot: null, createdAt: stamp, updatedAt: stamp, ...extra,
  }) as WealthPosition;

  it('offers accounts and unlinked items, not cards, linked rows or archived items', () => {
    const choices = transferChoices(
      [account('a', 'bank'), account('c', 'credit_card')],
      [item('invest'), item('loan', { positionKind: 'liability', positionType: 'other' }), item('linked', { linkedAccountId: 'a' }), item('old', { isArchived: true }), item('card', { positionKind: 'liability', positionType: 'credit_card' })],
      (position) => position.positionType,
    );
    expect(choices.map((choice) => choice.key)).toEqual(['account:a', 'position:invest', 'position:loan']);
    expect(choices[2].detail).toBe('Debt · other');
  });

  it('stores an item side as a position id and moves only the account side as cash', () => {
    expect(transferEndFields('position:invest')).toEqual({ accountId: '', positionId: 'invest' });
    expect(transferEndFields('account:a')).toEqual({ accountId: 'a', positionId: null });
    const toItem: AccountTransfer = { ...transfer, toAccountId: '', toPositionId: 'invest' };
    expect(transferCashMoves([toItem])).toEqual([expect.objectContaining({ accountId: 'a', transactionType: 'expense' })]);
    expect(transferSideId(toItem, 'to')).toBe('invest');
  });
});

describe('the Save changes pop up', () => {
  it('lists only what changed, old to new', () => {
    expect(editSummaryLines([
      { label: 'Name', from: 'DBS', to: 'DBS Savings' },
      { label: 'Type', from: 'Bank', to: 'Bank' },
      { label: 'Interest rate', from: '', to: '3' },
    ])).toEqual(['Name: DBS → DBS Savings', 'Interest rate: None → 3']);
    expect(editSummaryLines([{ label: 'Name', from: 'A', to: 'A ' }])).toEqual([]);
  });
});
