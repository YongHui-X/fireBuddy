import { describe, expect, it, vi } from 'vitest';
import { cardDebtPositions, cardDebtHistory } from './card-debt';
import { reducer } from './fire-buddy-store';
import { transactionPickerAccounts } from './recent-account';
import { createLocalTransaction, createTransactionDraft, draftToCreateInput, type Account, type WealthPositionSnapshot } from '@firebuddy/shared';

// Exercise the actual store transitions without loading device-only native modules.
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));
vi.mock('react-native', () => ({ AppState: {} }));

const timestamp = '2026-10-20T10:00:00.000Z';
const cash: Account = { id: 'cash', userId: 'user', name: 'Cash', type: 'cash', color: '#FFC300', lastFour: null, isDefault: true, createdAt: timestamp, updatedAt: timestamp };
const card: Account = { ...cash, id: 'existing-card', name: 'MariBank', type: 'credit_card', isDefault: false };
// This is the debt shape saved by WealthAddSheet before a transaction account has been attached.
const wealthCard = { ...cardDebtPositions([card], [])[0], id: 'wealth-card', linkedAccountId: null };
const snapshot: WealthPositionSnapshot = { id: 'opening', userId: 'user', wealthPositionId: wealthCard.id, valueDate: '2026-10-20', amount: '100.00', createdAt: timestamp, updatedAt: timestamp };

function emptyState(): Parameters<typeof reducer>[0] {
  return {
    seededOn: 'fresh', hydrated: true, notification: null, accounts: [cash], positions: [], snapshots: [],
    categories: [], transactions: [], tags: [], contributions: [], retirementPlan: null,
    essentialCategoryIds: [], recurringRules: [], cardRepayments: [], accountTransfers: [],
  };
}

describe('Wealth credit cards reach the Add transaction account picker', () => {
  it('saves the Wealth card, selects it for a purchase, and increases the same debt', () => {
    let state = reducer(emptyState(), { type: 'addPosition', position: wealthCard, snapshot });
    const option = transactionPickerAccounts(state.accounts).find((account) => account.name === 'MariBank');
    expect(option?.type).toBe('credit_card');
    expect(state.positions[0].linkedAccountId).toBe(option?.id);
    expect(cardDebtPositions(state.accounts, state.positions)).toHaveLength(0);

    const draft = { ...createTransactionDraft({ accounts: state.accounts, categories: [] }), accountId: option!.id, categoryId: 'food', amount: '25.00', date: '2026-10-20', description: 'Lunch' };
    const transaction = { ...createLocalTransaction(draftToCreateInput(draft), 'user'), createdAt: '2026-10-20T11:00:00.000Z' };
    state = reducer(state, { type: 'addTransaction', transaction });
    expect(cardDebtHistory(option!, state.positions[0], state.snapshots, state.transactions, [], '2026-10-20').at(-1)?.amount).toBe('125.00');
    expect(state.positions).toHaveLength(1);
    expect(state.snapshots).toEqual([snapshot]);
  });

  it('repairs a previously saved manual Wealth card on load and stays stable after another reload', () => {
    const legacy = { ...emptyState(), positions: [wealthCard], snapshots: [snapshot] };
    expect(transactionPickerAccounts(legacy.accounts).some((account) => account.type === 'credit_card')).toBe(false);
    const loaded = reducer(emptyState(), { type: 'hydrate', payload: legacy });
    expect(loaded.accounts.find((account) => account.type === 'credit_card')?.name).toBe('MariBank');
    const reloaded = reducer(emptyState(), { type: 'hydrate', payload: JSON.parse(JSON.stringify(loaded)) });
    expect(reloaded.accounts).toEqual(loaded.accounts);
    expect(reloaded.positions).toEqual(loaded.positions);
    expect(reloaded.snapshots).toEqual([snapshot]);
  });

  it('links a matching card already in Accounts without adding a second card or debt', () => {
    const state = reducer({ ...emptyState(), accounts: [cash, card] }, { type: 'addPosition', position: { ...wealthCard, name: '  maribank  ' }, snapshot });
    expect(state.accounts).toEqual([cash, card]);
    expect(state.positions[0].linkedAccountId).toBe(card.id);
    expect(cardDebtPositions(state.accounts, state.positions)).toHaveLength(0);
  });

  it('keeps same-name banks and separate card debts distinct, leaving other loans and archives untouched', () => {
    const bank = { ...card, type: 'bank' as const };
    const second = { ...wealthCard, id: 'second-card' };
    const loan = { ...wealthCard, id: 'loan', positionType: 'loan' as const };
    const archived = { ...wealthCard, id: 'archived', isArchived: true };
    const loaded = reducer(emptyState(), { type: 'hydrate', payload: { ...emptyState(), accounts: [cash, bank], positions: [wealthCard, second, loan, archived], snapshots: [snapshot] } });
    const cards = transactionPickerAccounts(loaded.accounts).filter((account) => account.type === 'credit_card');
    expect(cards).toHaveLength(2);
    expect(new Set(cards.map((account) => account.name)).size).toBe(2);
    expect(loaded.accounts.find((account) => account.id === bank.id)).toEqual(bank);
    expect(loaded.positions[0].linkedAccountId).not.toBe(loaded.positions[1].linkedAccountId);
    expect(loaded.positions.slice(2)).toEqual([loan, archived]);
  });

  it('keeps an existing explicit card link and the account default when restoring a backup', () => {
    const linked = { ...wealthCard, linkedAccountId: card.id };
    const restored = reducer(emptyState(), { type: 'hydrate', payload: { ...emptyState(), accounts: [cash, card], positions: [linked], snapshots: [snapshot] } });
    expect(restored.accounts).toEqual([cash, card]);
    expect(restored.positions).toEqual([linked]);
    expect(restored.snapshots).toEqual([snapshot]);
    expect(createTransactionDraft({ accounts: restored.accounts, categories: [] }).accountId).toBe(cash.id);
  });

  it('creates the account when an existing Wealth debt is changed to a credit card', () => {
    const loan = { ...wealthCard, positionType: 'loan' as const };
    const edited = reducer({ ...emptyState(), positions: [loan], snapshots: [snapshot] }, { type: 'updatePosition', id: loan.id, updates: { positionType: 'credit_card' } });
    const selected = transactionPickerAccounts(edited.accounts).find((account) => account.type === 'credit_card');
    expect(selected?.id).toBe(edited.positions[0].linkedAccountId);
    expect(edited.snapshots).toEqual([snapshot]);
  });
});
