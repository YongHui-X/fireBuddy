import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  canMovePositionKind,
  movedPositionKindChanges,
  createCurrencySettings,
  restoreCurrencySettings,
  roundCurrency,
  type CurrencySettings,
  createDemoTransactions,
  createDemoWealth,
  createLocalTransaction,
  categoryColors,
  demoAccounts,
  demoCategories,
  insuranceCategory,
  subscriptionsCategory,
  govtMoneyCategory,
  withBuiltInCategory,
  withInsuranceCategory,
  demoCategoryIds,
  demoProfile,
  demoTags,
  dedupeSameDaySnapshots,
  accountBalances,
  isAccountBalancePosition,
  latestSnapshotByPosition,
  withLinkedBalances,
  withCpfFromSalary,
  deleteAccountMoving,
  demoUserId,
  getDeviceDateKey,
  initialDataset,
  materialiseRecurring,
  createRecurringRule,
  type RecurringFrequency,
  type RecurringRule,
  type Account,
  type Category,
  type CreateAccountInput,
  type CreateCategoryInput,
  type CreateTransactionInput,
  type CreateWealthContributionInput,
  type CreateWealthPositionInput,
  type CreateWealthSnapshotInput,
  type RetirementPlan,
  type Tag,
  type Transaction,
  type UpdateAccountInput,
  type UpdateCategoryInput,
  type UpdateTransactionInput,
  type UpdateWealthPositionInput,
  type WealthContribution,
  type WealthPosition,
  type WealthPositionSnapshot,
  type WealthPositionType,
  shortenDefaultCategoryNames,
  withTransferredValues,
  upgradeDefaultCategoryColors,
} from '@firebuddy/shared';
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { hasDemoTransactions, refreshDemoSlices } from './demo-refresh';
import { CARD_POSITION_PREFIX, cardDebtHistory, cardDebtPositions, linkedCardDebt, repaymentCashMoves, repaymentError, restoreCardRepayments, type CardRepayment } from './card-debt';
import { DEMO_STORAGE_KEYS, STORAGE_KEYS } from './storage-keys';
import { withWealthCardAccounts } from './wealth-card-accounts';
import { restoreAccountTransfers, transferCashMoves, transferChoices, transferEndFields, transferError, type AccountTransfer } from './transfers';
import { createRecordPersistence } from './record-persistence';
import { unvaluedCashPositions } from './wealth-display';
import { createMobileDemoRetirementPlan, withMobileSalaryAssumptions } from './salary-plan';

/** How a toast reads: 'success' shows a tick, 'error' a warning sign, 'info' no sign. */
export type ToastTone = 'success' | 'error' | 'info';

/**
 * On-device records for the native app, persisted to AsyncStorage so edits survive a restart.
 * Development can seed a demo saver; production starts with empty records.
 */

export interface Records {
  /** Null until the owner confirms the meaning of legacy amounts. Travels with backups. */
  currencySettings?: CurrencySettings | null;
  categories: Category[];
  accounts: Account[];
  transactions: Transaction[];
  tags: Tag[];
  positions: WealthPosition[];
  snapshots: WealthPositionSnapshot[];
  contributions: WealthContribution[];
  retirementPlan: RetirementPlan | null;
  /** Expense categories the emergency reserve must cover; drives the Budgets screen and runway maths. */
  essentialCategoryIds: string[];
  /** Repeating transactions (salary, rent, subscriptions); due copies are added when the app opens. */
  recurringRules: RecurringRule[];
  /** Transfers from cash or bank accounts to cards, kept separate from spending and income. */
  cardRepayments: CardRepayment[];
  /** Money moved between cash or bank accounts (PRD 6.4.2), never income or spending. */
  accountTransfers: AccountTransfer[];
}

const RECORD_KEYS: readonly (keyof Records)[] = ['categories', 'accounts', 'transactions', 'tags', 'positions', 'snapshots', 'contributions', 'retirementPlan', 'essentialCategoryIds'];

/** Check the legacy required slices; optional newer slices get empty defaults on restore. */
export function isStoredRecords(value: unknown): value is Records {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return RECORD_KEYS.every((key) => (key === 'retirementPlan'
    ? candidate[key] === null || (typeof candidate[key] === 'object' && candidate[key] !== null)
    : Array.isArray(candidate[key])));
}

interface StoreState extends Records {
  seededOn: string;
  hydrated: boolean;
  notification: { id: number; message: string; tone: ToastTone } | null;
}

type Action =
  | { type: 'setCurrencySettings'; settings: CurrencySettings }
  | { type: 'hydrate'; payload: Records & { seededOn: string } }
  | { type: 'addTransaction'; transaction: Transaction }
  | { type: 'addTransactions'; transactions: Transaction[]; contributions?: WealthContribution[] }
  | { type: 'updateTransaction'; id: string; updates: UpdateTransactionInput }
  | { type: 'deleteTransaction'; id: string }
  | { type: 'addCardRepayment'; repayment: CardRepayment }
  | { type: 'updateCardRepayment'; repayment: CardRepayment }
  | { type: 'deleteCardRepayment'; id: string }
  | { type: 'addAccountTransfer'; transfer: AccountTransfer }
  | { type: 'deleteAccountTransfer'; id: string }
  | { type: 'removeCardRecords'; cardAccountId: string }
  | { type: 'addCategory'; category: Category }
  | { type: 'updateCategory'; id: string; updates: UpdateCategoryInput }
  | { type: 'deleteCategory'; id: string }
  | { type: 'addTag'; tag: Tag }
  | { type: 'renameTag'; id: string; name: string }
  | { type: 'deleteTag'; id: string }
  | { type: 'addAccount'; account: Account }
  | { type: 'updateAccount'; id: string; updates: UpdateAccountInput }
  | { type: 'deleteAccount'; id: string }
  | { type: 'applyAccountDeletion'; accounts: Account[]; transactions: Transaction[]; recurringRules?: RecurringRule[] }
  | { type: 'runRecurring'; today: string }
  | { type: 'addRecurringRule'; rule: RecurringRule }
  | { type: 'updateRecurringRule'; rule: RecurringRule }
  | { type: 'deleteRecurringRule'; id: string }
  | { type: 'setEssentialCategoryIds'; ids: string[] }
  | { type: 'addPosition'; position: WealthPosition; snapshot: WealthPositionSnapshot }
  | { type: 'updatePosition'; id: string; updates: UpdateWealthPositionInput }
  | { type: 'archivePosition'; id: string }
  | { type: 'movePositionKind'; id: string; toType?: WealthPositionType }
  | { type: 'deletePosition'; id: string }
  | { type: 'addClosedCardRecord'; position: WealthPosition }
  | { type: 'addSnapshot'; snapshot: WealthPositionSnapshot }
  | { type: 'deleteSnapshot'; id: string }
  | { type: 'addContribution'; contribution: WealthContribution }
  | { type: 'deleteContribution'; id: string }
  | { type: 'setRetirementPlan'; plan: RetirementPlan | null }
  | { type: 'notify'; message: string; tone: ToastTone }
  | { type: 'dismissNotification' };

/**
 * `seededOn` value for a dataset the person started empty ("Start fresh" in Profile). The demo
 * calendar refresh skips it, so the sample transactions never come back on their own.
 */
export const FRESH_DATASET = 'fresh';

/** An empty start for a new user: standard categories, one Cash account, nothing recorded yet. */
function freshState(): Records & { seededOn: string } {
  const cash = demoAccounts.find((account) => account.type === 'cash');
  return {
    seededOn: FRESH_DATASET,
    categories: [...withBuiltInCategory(withBuiltInCategory(withInsuranceCategory(shortenDefaultCategoryNames(demoCategories), insuranceCategory), subscriptionsCategory), govtMoneyCategory)],
    // Fresh Cash is visible in Wealth and needs an entered balance before it contributes.
    accounts: cash ? [{ ...cash, isDefault: true, trackBalance: true }] : [],
    transactions: [],
    tags: [],
    positions: [],
    snapshots: [],
    contributions: [],
    retirementPlan: null,
    essentialCategoryIds: [demoCategoryIds.food, demoCategoryIds.utilities, demoCategoryIds.health],
    recurringRules: [],
    cardRepayments: [],
    accountTransfers: [],
    currencySettings: null,
  };
}

/** Build every dated demo slice from one device date so their refresh marker agrees. */
function seedState(todayKey = getDeviceDateKey()): Records & { seededOn: string } {
  const wealth = createDemoWealth(todayKey);
  return {
    seededOn: todayKey,
    categories: [...withBuiltInCategory(withBuiltInCategory(withInsuranceCategory(shortenDefaultCategoryNames(demoCategories), insuranceCategory), subscriptionsCategory), govtMoneyCategory)],
    accounts: [...demoAccounts],
    transactions: createDemoTransactions(todayKey),
    tags: [...demoTags],
    positions: wealth.positions,
    snapshots: wealth.snapshots,
    contributions: wealth.contributions,
    retirementPlan: createMobileDemoRetirementPlan(todayKey),
    // The same starting selection the web demo uses: food, bills and healthcare.
    essentialCategoryIds: [demoCategoryIds.food, demoCategoryIds.utilities, demoCategoryIds.health],
    recurringRules: [],
    cardRepayments: [],
    accountTransfers: [],
    currencySettings: null,
  };
}

/** Apply local edits atomically, keeping Wealth credit cards paired with their transaction accounts. */
export function reducer(state: StoreState, action: Action): StoreState {
  const now = new Date().toISOString();
  switch (action.type) {
    case 'setCurrencySettings':
      if (state.currencySettings && action.settings.accountCurrency !== state.currencySettings.accountCurrency) throw new Error('Account currency is fixed.');
      return { ...state, currencySettings: action.settings, positions: state.currencySettings ? state.positions : state.positions.map((position) => ({ ...position, currency: action.settings.accountCurrency })) };
    case 'hydrate':
      return withWealthCardAccounts({ ...state, ...action.payload, hydrated: true }, categoryColors[0]);
    case 'addTransaction':
      return { ...state, transactions: [action.transaction, ...state.transactions] };
    case 'addTransactions': {
      const contributions = action.contributions ?? [];
      if (!action.transactions.length && !contributions.length) return state;
      return { ...state, transactions: [...action.transactions, ...state.transactions], contributions: contributions.length ? [...state.contributions, ...contributions] : state.contributions };
    }
    case 'updateTransaction':
      return {
        ...state,
        transactions: state.transactions.map((transaction) =>
          transaction.id === action.id ? { ...transaction, ...action.updates, updatedAt: now } : transaction,
        ),
      };
    case 'deleteTransaction':
      return { ...state, transactions: state.transactions.filter((transaction) => transaction.id !== action.id) };
    case 'addCardRepayment':
      return { ...state, cardRepayments: [action.repayment, ...state.cardRepayments] };
    case 'updateCardRepayment':
      return { ...state, cardRepayments: state.cardRepayments.map((item) => item.id === action.repayment.id ? action.repayment : item) };
    case 'deleteCardRepayment':
      return { ...state, cardRepayments: state.cardRepayments.filter((item) => item.id !== action.id) };
    case 'addAccountTransfer':
      return { ...state, accountTransfers: [action.transfer, ...state.accountTransfers] };
    case 'deleteAccountTransfer':
      return { ...state, accountTransfers: state.accountTransfers.filter((item) => item.id !== action.id) };
    case 'removeCardRecords':
      // Deleting a card with "Delete them too": its purchases, repayments and repeats go with it.
      return {
        ...state,
        transactions: state.transactions.filter((item) => item.accountId !== action.cardAccountId),
        cardRepayments: state.cardRepayments.filter((item) => item.cardAccountId !== action.cardAccountId),
        recurringRules: state.recurringRules.filter((rule) => rule.template.accountId !== action.cardAccountId),
      };
    case 'addCategory':
      return { ...state, categories: [...state.categories, action.category] };
    case 'updateCategory':
      return {
        ...state,
        categories: state.categories.map((category) => (category.id === action.id ? { ...category, ...action.updates } : category)),
      };
    case 'deleteCategory':
      return {
        ...state,
        categories: state.categories.filter((category) => category.id !== action.id),
        // Orphaned transactions keep their history and become uncategorised, as on the web.
        transactions: state.transactions.map((transaction) =>
          transaction.categoryId === action.id ? { ...transaction, categoryId: null, updatedAt: now } : transaction,
        ),
        essentialCategoryIds: state.essentialCategoryIds.filter((id) => id !== action.id),
        recurringRules: state.recurringRules.map((rule) =>
          rule.template.categoryId === action.id ? { ...rule, template: { ...rule.template, categoryId: null }, updatedAt: now } : rule,
        ),
      };
    case 'addTag':
      return { ...state, tags: [...state.tags, action.tag] };
    case 'renameTag':
      return { ...state, tags: state.tags.map((tag) => (tag.id === action.id ? { ...tag, name: action.name, updatedAt: now } : tag)) };
    case 'deleteTag':
      return {
        ...state,
        tags: state.tags.filter((tag) => tag.id !== action.id),
        // A removed tag detaches from its transactions; the transactions themselves stay.
        transactions: state.transactions.map((transaction) =>
          transaction.tagIds.includes(action.id) ? { ...transaction, tagIds: transaction.tagIds.filter((id) => id !== action.id), updatedAt: now } : transaction,
        ),
        recurringRules: state.recurringRules.map((rule) =>
          rule.template.tagIds.includes(action.id) ? { ...rule, template: { ...rule.template, tagIds: rule.template.tagIds.filter((id) => id !== action.id) }, updatedAt: now } : rule,
        ),
      };
    case 'addAccount':
      return { ...state, accounts: [...state.accounts, action.account] };
    case 'updateAccount':
      return {
        ...state,
        accounts: state.accounts.map((account) => (account.id === action.id ? { ...account, ...action.updates, updatedAt: now } : account)),
      };
    case 'deleteAccount':
      return { ...state, accounts: state.accounts.filter((account) => account.id !== action.id) };
    case 'applyAccountDeletion':
      return { ...state, accounts: action.accounts, transactions: action.transactions, recurringRules: action.recurringRules ?? state.recurringRules };
    case 'runRecurring': {
      // Silent on purpose (owner, 6 Oct 2026): due copies simply appear in the ledger.
      const result = materialiseRecurring(state.recurringRules, action.today, now);
      if (result.inputs.length === 0) return state;
      const added = result.inputs.map((input) => createLocalTransaction(input, demoUserId));
      return { ...state, recurringRules: result.rules, transactions: [...added.reverse(), ...state.transactions] };
    }
    case 'addRecurringRule':
      return { ...state, recurringRules: [...state.recurringRules, action.rule] };
    case 'updateRecurringRule':
      return { ...state, recurringRules: state.recurringRules.map((rule) => (rule.id === action.rule.id ? action.rule : rule)) };
    case 'deleteRecurringRule':
      return { ...state, recurringRules: state.recurringRules.filter((rule) => rule.id !== action.id) };
    case 'setEssentialCategoryIds':
      return { ...state, essentialCategoryIds: action.ids };
    case 'addPosition':
      return withWealthCardAccounts({ ...state, positions: [...state.positions, action.position], snapshots: [...state.snapshots, action.snapshot] }, categoryColors[0]);
    case 'updatePosition':
      return withWealthCardAccounts({
        ...state,
        positions: state.positions.map((position) => (position.id === action.id ? { ...position, ...action.updates, updatedAt: now } : position)),
      }, categoryColors[0]);
    case 'addClosedCardRecord':
      // Already archived and unlinked, with no values, so it only shows in Recent updates.
      return { ...state, positions: [...state.positions, action.position] };
    case 'movePositionKind': {
      // Keyed into the wrong list: the item and its values move; a debt never funds the plan.
      const moving = state.positions.find((position) => position.id === action.id);
      if (!moving || !canMovePositionKind(moving)) return state;
      // A debt moved in as a credit card gets its own card in Accounts, as when one is added in Wealth.
      return withWealthCardAccounts({
        ...state,
        positions: state.positions.map((position) => (position.id === action.id ? { ...position, ...movedPositionKindChanges(position, action.toType), updatedAt: now } : position)),
        retirementPlan: state.retirementPlan
          ? { ...state.retirementPlan, assetIds: state.retirementPlan.assetIds.filter((id) => id !== action.id) }
          : null,
      }, categoryColors[0]);
    }
    case 'deletePosition':
      // Permanent: the item, its values and contributions go, and the plan stops counting it.
      return {
        ...state,
        positions: state.positions.filter((position) => position.id !== action.id),
        snapshots: state.snapshots.filter((snapshot) => snapshot.wealthPositionId !== action.id),
        contributions: state.contributions.filter((contribution) => contribution.wealthPositionId !== action.id),
        retirementPlan: state.retirementPlan
          ? { ...state.retirementPlan, assetIds: state.retirementPlan.assetIds.filter((id) => id !== action.id) }
          : null,
      };
    case 'archivePosition':
      return {
        ...state,
        positions: state.positions.map((position) => (position.id === action.id ? { ...position, isArchived: true, archivedAt: now, updatedAt: now } : position)),
        // An archived asset can no longer fund the plan, so it drops out of the chosen set.
        retirementPlan: state.retirementPlan
          ? { ...state.retirementPlan, assetIds: state.retirementPlan.assetIds.filter((id) => id !== action.id) }
          : null,
      };
    case 'addSnapshot': {
      // One value per position per date: re-saving a date replaces that day's value.
      const sameDay = state.snapshots.find((item) => item.wealthPositionId === action.snapshot.wealthPositionId && item.valueDate === action.snapshot.valueDate);
      return sameDay
        ? { ...state, snapshots: state.snapshots.map((item) => (item.id === sameDay.id ? { ...item, amount: action.snapshot.amount, updatedAt: action.snapshot.updatedAt } : item)) }
        : { ...state, snapshots: [...state.snapshots, action.snapshot] };
    }
    case 'deleteSnapshot':
      return { ...state, snapshots: state.snapshots.filter((snapshot) => snapshot.id !== action.id) };
    case 'addContribution':
      return { ...state, contributions: [...state.contributions, action.contribution] };
    case 'deleteContribution':
      return { ...state, contributions: state.contributions.filter((contribution) => contribution.id !== action.id) };
    case 'setRetirementPlan':
      return { ...state, retirementPlan: action.plan };
    case 'notify':
      return { ...state, notification: { id: Date.now(), message: action.message, tone: action.tone } };
    case 'dismissNotification':
      return { ...state, notification: null };
    default:
      return state;
  }
}

/** The fallback is a function so a slice that is already saved never builds it. */
function parseStored<T>(raw: string | null | undefined, fallback: () => T): T {
  if (!raw) return fallback();
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T) : fallback();
  } catch {
    return fallback();
  }
}

function parseStoredObject<T>(raw: string | null | undefined, fallback: () => T): T {
  if (!raw) return fallback();
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed === null || (typeof parsed === 'object' && !Array.isArray(parsed)) ? (parsed as T) : fallback();
  } catch {
    return fallback();
  }
}

/** Keep every ledger value if currency metadata is damaged; ask for confirmation again. */
function storedCurrency(raw: string | null | undefined) {
  try { return restoreCurrencySettings(parseStoredObject(raw, () => null)); } catch { return null; }
}

function newId(prefix: string) {
  return `local-${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

export interface FireBuddyStore extends Omit<StoreState, 'notification'> {
  setCurrencySettings: (account: string, reporting?: string, rate?: string) => void;
  demoMode: true;
  /**
   * `snapshots` plus computed values for cash assets linked to an account (PRD 6.4.1). Every
   * balance, net worth, runway, FIRE and DouDou calculation reads this; editing and history read
   * `snapshots`, the values the user actually entered.
   */
  balanceSnapshots: readonly WealthPositionSnapshot[];
  /** Saved positions plus unvalued account rows until a linked balance is entered. */
  balancePositions: readonly WealthPosition[];
  /**
   * Confirm an account with the explicitly entered dated balance. Never assume zero.
   * Returns stored positions unchanged.
   */
  adoptAccountBalance: (position: WealthPosition, balance: CreateWealthSnapshotInput) => WealthPosition;
  profile: typeof demoProfile;
  addTransaction: (input: CreateTransactionInput) => Transaction;
  /** Add many at once (an import): one update and one save, with IDs that cannot collide. */
  /** Adds many transactions, and optionally Wealth contributions, in one update (the import). */
  addTransactions: (inputs: readonly CreateTransactionInput[], contributions?: readonly CreateWealthContributionInput[]) => Transaction[];
  updateTransaction: (id: string, updates: UpdateTransactionInput) => void;
  deleteTransaction: (id: string) => void;
  duplicateTransaction: (id: string) => Transaction | null;
  addCardRepayment: (cardAccountId: string, payingAccountId: string, amount: string, date: string) => string | null;
  updateCardRepayment: (id: string, payingAccountId: string, amount: string, date: string) => string | null;
  deleteCardRepayment: (id: string) => void;
  correctCardDebt: (cardAccountId: string, amount: string, date: string) => string | null;
  /** Move money between two cash or bank accounts; returns an error message or null. */
  /** `from` and `to` are `account:<id>` or `position:<id>` choice keys; a bare id is an account. */
  addAccountTransfer: (from: string, to: string, amount: string, date: string) => string | null;
  deleteAccountTransfer: (id: string) => void;
  /**
   * Archive a credit card (PRD 6.4.2): what is owed moves to `target` (an existing debt's id, or a
   * new debt's name), then the card leaves Wealth. Returns an error message or null.
   */
  archiveCard: (cardAccountId: string, target: { debtId: string } | { newDebtName: string } | null) => string | null;
  /**
   * Delete a credit card: its transactions and repeats move to `moveTo`, or with `moveTo` null they
   * are deleted with it. Its repayments go too, and its debt in Wealth is archived.
   */
  deleteCard: (cardAccountId: string, moveTo: string | null) => boolean;
  addCategory: (input: CreateCategoryInput) => Category;
  updateCategory: (id: string, updates: UpdateCategoryInput) => void;
  deleteCategory: (id: string) => void;
  addTag: (name: string) => Tag;
  renameTag: (id: string, name: string) => void;
  deleteTag: (id: string) => void;
  addAccount: (input: CreateAccountInput, openingDebtAmount?: string) => Account;
  updateAccount: (id: string, updates: UpdateAccountInput) => void;
  /** Refuses the default account and any account still referenced by a transaction; returns whether it was removed. */
  deleteAccount: (id: string, moveTo?: string | null) => boolean;
  setDefaultAccount: (id: string) => void;
  setEssentialCategoryIds: (ids: string[]) => void;
  /** Every record slice, for the encrypted backup file. */
  exportRecords: () => Records;
  /** Replace every slice with a restored backup and persist it. */
  replaceRecords: (records: Records) => Promise<void>;
  getCategoryById: (id: string | null | undefined) => Category | undefined;
  getAccountById: (id: string | null | undefined) => Account | undefined;
  /** Creates the position together with its first dated value. */
  addPosition: (input: CreateWealthPositionInput, snapshot: CreateWealthSnapshotInput) => WealthPosition;
  updatePosition: (id: string, updates: UpdateWealthPositionInput) => void;
  archivePosition: (id: string) => void;
  /** Moves an item keyed into the wrong list between assets and debts (not account, card or CPF rows). */
  movePositionKind: (id: string, toType?: WealthPositionType) => void;
  /** Permanently deletes an item that does not follow an account, with its values and contributions. */
  deletePosition: (id: string) => void;
  addSnapshot: (positionId: string, input: CreateWealthSnapshotInput) => WealthPositionSnapshot;
  deleteSnapshot: (id: string) => void;
  addContribution: (input: CreateWealthContributionInput) => WealthContribution;
  deleteContribution: (id: string) => void;
  setRetirementPlan: (plan: RetirementPlan | null) => void;
  /** Save a transaction and make it repeat; it becomes occurrence 0 of the new rule. */
  /** `firstRepeatDate` sets the first copy's date when it differs from one period after `input.date`. */
  addRecurringTransaction: (input: CreateTransactionInput, frequency: RecurringFrequency, endDate: string | null, firstRepeatDate?: string | null) => { transaction: Transaction; rule: RecurringRule };
  /** Replace a rule (template, schedule, pause state); past copies are left as they are. */
  updateRecurringRule: (rule: RecurringRule) => void;
  /** Stop a rule. Copies already recorded stay in the ledger. */
  deleteRecurringRule: (id: string) => void;
  /** Show a toast. 'success' (the default) carries a tick; 'error' a warning sign; 'info' no sign. */
  notify: (message: string, tone?: ToastTone) => void;
  dismissNotification: () => void;
  clearDemoData: () => Promise<void>;
  /** Empty every record for a clean start; `clearDemoData` brings the demo dataset back. */
  startFresh: () => Promise<void>;
  /** True when the records began from "Start fresh" rather than the demo dataset. */
  isFreshDataset: boolean;
}

const StoreContext = createContext<FireBuddyStore | null>(null);
/** Launch readiness and the toast, kept apart from the records so a toast never re-renders financial screens. */
export interface FireBuddyStatus extends Pick<StoreState, 'hydrated' | 'notification'>, Pick<FireBuddyStore, 'dismissNotification'> {
  /** True when saved records exist but could not be read. Nothing is loaded or saved until a retry succeeds. */
  loadFailed: boolean;
  retryLoad: () => void;
}

const StoreStatusContext = createContext<FireBuddyStatus | null>(null);

/** Run one slice's upgrade; if the saved rows are not what it expects, keep them as they are. */
function upgraded<T>(value: T, upgrade: (value: T) => T): T {
  try {
    return upgrade(value);
  } catch {
    return value;
  }
}

/** Hydrate local records and expose stable record and shell status contexts. */
export function FireBuddyStoreProvider({ children }: { children: ReactNode }) {
  const [persistence] = useState(() => createRecordPersistence(AsyncStorage));
  const [state, dispatch] = useReducer(reducer, {
    seededOn: '',
    hydrated: false,
    categories: [],
    accounts: [],
    transactions: [],
    tags: [],
    positions: [],
    snapshots: [],
    contributions: [],
    retirementPlan: null,
    essentialCategoryIds: [],
    recurringRules: [],
    cardRepayments: [],
    accountTransfers: [],
    currencySettings: null,
    notification: null,
  });
  // Toast changes leave the record context unchanged, so financial screens do not rerender.
  const recordsState = useMemo(() => ({
    seededOn: state.seededOn, hydrated: state.hydrated,
    transactions: state.transactions, categories: state.categories, accounts: state.accounts,
    tags: state.tags, positions: state.positions, snapshots: state.snapshots,
    contributions: state.contributions, retirementPlan: state.retirementPlan,
    essentialCategoryIds: state.essentialCategoryIds, recurringRules: state.recurringRules,
    cardRepayments: state.cardRepayments,
    accountTransfers: state.accountTransfers,
    currencySettings: state.currencySettings,
  }), [state.seededOn, state.hydrated, state.transactions, state.categories, state.accounts, state.tags, state.positions, state.snapshots, state.contributions, state.retirementPlan, state.essentialCategoryIds, state.recurringRules, state.cardRepayments, state.accountTransfers, state.currencySettings]);
  // A failed read never falls back to an empty dataset: hydrating one would save it over the real
  // records (PRD 2.4). The app waits on a retry screen instead, and nothing is written.
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const retryLoad = useCallback(() => {
    setLoadFailed(false);
    setLoadAttempt((attempt) => attempt + 1);
  }, []);
  useEffect(() => {
    let cancelled = false;
    persistence.load(DEMO_STORAGE_KEYS)
      .then(({ stored, transactions: storedTransactions }) => {
        if (cancelled) return;
        const hasStoredRecords = storedTransactions !== null || Object.values(stored).some((value) => value != null);
        const start = initialDataset({ hasStoredRecords, isDev: __DEV__ });
        // A brand-new production install starts empty; development builds start on the demo data.
        // Built only when a slice is missing or the demo needs its date, so a returning launch with
        // saved records skips building the whole demo dataset. A "Start fresh" dataset never
        // fills a missing slice with demo records.
        let seedCache: ReturnType<typeof seedState> | undefined;
        const seed = () => (seedCache ??= start === 'fresh' || stored[STORAGE_KEYS.seededOn] === FRESH_DATASET ? freshState() : seedState());
        const applied = parseStored<string[]>(stored[STORAGE_KEYS.categoryMigrations], () => []);
        // Each built-in category arrives once; deleting it afterwards is respected.
        const builtIns: [string, Category][] = [['insurance', insuranceCategory], ['subscriptions', subscriptionsCategory], ['govt_money', govtMoneyCategory]];
        const addOnce = (categories: readonly Category[]) => builtIns.reduce((list, [key, category]) => (applied.includes(key) ? list : withBuiltInCategory(list, category)), categories);
        const pending = [...builtIns.map(([key]) => key), 'short_names'].filter((key) => !applied.includes(key));
        // Built-in names are shortened once; names can be edited since 5 Dec 2026, so a later rename is kept.
        const shorten = (categories: readonly Category[]) => (applied.includes('short_names') ? categories : shortenDefaultCategoryNames(categories));
        if (pending.length) AsyncStorage.setItem(STORAGE_KEYS.categoryMigrations, JSON.stringify([...applied, ...pending])).catch(() => undefined);
        const records: Records = {
          // Default categories saved before the multi-colour chart palette move onto it once.
          // Built-in categories also move to their short phone names (Health, Bills) once.
          // The built-in Insurance, Subscriptions and Govt money categories arrive once; deleting one afterwards is respected.
          categories: upgraded(parseStored<Category[]>(stored[STORAGE_KEYS.categories], () => seed().categories), (list) => [...addOnce(shorten(upgradeDefaultCategoryColors(list)))]),
          accounts: parseStored(stored[STORAGE_KEYS.accounts], () => seed().accounts),
          transactions: storedTransactions ?? seed().transactions,
          tags: parseStored(stored[STORAGE_KEYS.tags], () => seed().tags),
          // CPF SA lines saved as "CPF SA or RA" take the shorter name (owner, 11 Oct 2026).
          positions: upgraded(parseStored<WealthPosition[]>(stored[STORAGE_KEYS.positions], () => seed().positions), (list) => list.map((item) => (item.cpfAccount === 'sa' && item.name === 'CPF SA or RA' ? { ...item, name: 'CPF SA' } : item))),
          // Same-day duplicates from before re-saving a date replaced it collapse to the newest.
          snapshots: upgraded(parseStored<WealthPositionSnapshot[]>(stored[STORAGE_KEYS.snapshots], () => seed().snapshots), (list) => [...dedupeSameDaySnapshots(list)]),
          contributions: parseStored(stored[STORAGE_KEYS.contributions], () => seed().contributions),
          retirementPlan: parseStoredObject(stored[STORAGE_KEYS.retirementPlan], () => seed().retirementPlan),
          essentialCategoryIds: parseStored(stored[STORAGE_KEYS.essentialCategories], () => seed().essentialCategoryIds),
          recurringRules: parseStored(stored[STORAGE_KEYS.recurringRules], () => seed().recurringRules),
          cardRepayments: parseStored(stored[STORAGE_KEYS.cardRepayments], () => seed().cardRepayments),
          accountTransfers: parseStored<AccountTransfer[]>(stored[STORAGE_KEYS.accountTransfers], () => []),
          currencySettings: storedCurrency(stored[STORAGE_KEYS.currencySettings]),
        };
        // A fresh dataset is the person's own; only the demo dataset follows the calendar.
        const fresh = start === 'fresh' || stored[STORAGE_KEYS.seededOn] === FRESH_DATASET;
        // Demo accounts saved before `trackBalance` existed must not start counting on top of the
        // demo's hand-entered wealth (PRD 6.4.1); a person's own records are left as they are.
        if (!fresh) {
          const demoIds = new Set(demoAccounts.map((account) => account.id));
          records.accounts = upgraded(records.accounts, (list) => list.map((account) => (demoIds.has(account.id) && account.trackBalance === undefined ? { ...account, trackBalance: false } : account)));
        } else {
          // A person's account switched off by the old archive rule (8-9 Oct 2026) counts again,
          // from the moment it was switched off, so transactions logged since then show up.
          records.accounts = upgraded(records.accounts, (list) => list.map((account) => (account.trackBalance === false ? { ...account, trackBalance: true, balanceFrom: account.balanceFrom ?? account.updatedAt } : account)));
        }
        const refreshed = fresh
          ? { seededOn: FRESH_DATASET }
          : refreshDemoSlices(records, stored[STORAGE_KEYS.seededOn], getDeviceDateKey());
        // The first save after launch skips every slice and month that still matches what was read.
        dispatch({
          type: 'hydrate',
          payload: {
            ...records,
            ...refreshed,
          },
        });
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [persistence, loadAttempt]);

  // Persist after hydration so a refreshed calendar seed is recorded before the next launch.
  useEffect(() => {
    if (!recordsState.hydrated) return;
    // The edit stays on screen and is written again with the next change; say so rather than fail silently.
    persistence.save(recordsState).catch(() => dispatch({ type: 'notify', message: 'Could not save your last change. Check your phone storage.', tone: 'error' }));
  }, [persistence, recordsState]);

  // Add due recurring copies once the records are loaded, and again whenever the app comes back
  // to the foreground (a new day may have started while it sat in the background).
  useEffect(() => {
    if (!state.hydrated) return undefined;
    dispatch({ type: 'runRecurring', today: getDeviceDateKey() });
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') dispatch({ type: 'runRecurring', today: getDeviceDateKey() });
    });
    return () => subscription.remove();
  }, [state.hydrated]);

  const { categories, accounts, transactions } = state;
  const { balanceSnapshots, balancePositions } = useMemo(() => {
    const today = getDeviceDateKey();
    const cashAccounts = accounts.filter((account) => account.type !== 'credit_card');
    const cashMoves = [...transactions, ...repaymentCashMoves(state.cardRepayments), ...transferCashMoves(state.accountTransfers)];
    const automatic = unvaluedCashPositions(cashAccounts, state.positions);
    const cardPositions = cardDebtPositions(accounts, state.positions);
    const supersededCardIds = new Set(state.positions.filter((position) => position.positionType === 'credit_card' && position.linkedAccountId
      && linkedCardDebt(state.positions, position.linkedAccountId)?.id !== position.id).map((position) => position.id));
    const cardSnapshots = accounts.filter((account) => account.type === 'credit_card').flatMap((account) => {
      const position = linkedCardDebt(state.positions, account.id) ?? cardPositions.find((item) => item.linkedAccountId === account.id);
      if (!position) return [];
      const saved = state.snapshots.filter((item) => item.wealthPositionId === position.id);
      return cardDebtHistory(account, position, saved, transactions, state.cardRepayments, today);
    });
    // An account nothing in Wealth follows yet counts from its transactions, from zero, and is
    // shown as estimated until a balance is entered (PRD 6.4.1, 5a; owner, 15 Nov 2026).
    const estimated = accountBalances(cashAccounts, state.positions, cashMoves, today).snapshots;
    return {
      // CPF lines also gain each month's CPF from salary since their latest entered balance (PRD 6.4.2).
      // Transfers to and from Wealth items that follow no account change those items too (owner, 29 Nov 2026).
      balanceSnapshots: [...withTransferredValues(state.positions, state.snapshots, withCpfFromSalary(state.positions, withLinkedBalances(state.positions, state.snapshots, cashMoves, today), state.retirementPlan, today), state.accountTransfers, today).filter((item) => !state.positions.some((position) => position.positionType === 'credit_card' && position.linkedAccountId && position.id === item.wealthPositionId)), ...cardSnapshots, ...estimated],
      balancePositions: [...state.positions.filter((position) => !supersededCardIds.has(position.id)), ...automatic, ...cardPositions].map((position) => ({ ...position, currency: state.currencySettings?.accountCurrency ?? position.currency })),
    };
  }, [accounts, state.positions, state.snapshots, state.cardRepayments, state.accountTransfers, state.retirementPlan, transactions, state.currencySettings]);
  /**
   * Save each linked position's current computed value as an entered balance dated today, so its
   * value does not jump when it stops following its account (unlink, archive, account deleted).
   */
  const freezeLinkedValues = useCallback((positionIds: readonly string[]) => {
    const today = getDeviceDateKey();
    const values = latestSnapshotByPosition(balanceSnapshots, today);
    const timestamp = new Date().toISOString();
    for (const id of positionIds) {
      const value = values.get(id);
      if (!value) continue;
      dispatch({ type: 'addSnapshot', snapshot: { id: newId('snapshot'), userId: demoUserId, wealthPositionId: id, valueDate: today, amount: value.amount, createdAt: timestamp, updatedAt: timestamp } });
    }
  }, [balanceSnapshots]);

  const categoriesById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const accountsById = useMemo(() => new Map(accounts.map((account) => [account.id, account])), [accounts]);
  const getCategoryById = useCallback((id: string | null | undefined) => id ? categoriesById.get(id) : undefined, [categoriesById]);
  const getAccountById = useCallback((id: string | null | undefined) => id ? accountsById.get(id) : undefined, [accountsById]);
  /** Establish account currency once, then change only the reporting conversion. */
  const setCurrencySettings = useCallback((account: string, reporting = account, rate = '1') => {
    if (state.currencySettings && account !== state.currencySettings.accountCurrency) throw new Error('Account currency is fixed.');
    dispatch({ type: 'setCurrencySettings', settings: createCurrencySettings(account, reporting, rate) });
  }, [state.currencySettings]);
  const notify = useCallback((message: string, tone: ToastTone = 'success') => dispatch({ type: 'notify', message, tone }), []);
  const dismissNotification = useCallback(() => dispatch({ type: 'dismissNotification' }), []);

  const addTransaction = useCallback((input: CreateTransactionInput) => {
    const transaction = createLocalTransaction(input, demoUserId);
    dispatch({ type: 'addTransaction', transaction });
    return transaction;
  }, []);

  const addTransactions = useCallback((inputs: readonly CreateTransactionInput[], contributionInputs: readonly CreateWealthContributionInput[] = []) => {
    const now = new Date();
    const transactions = inputs.map((input, index) => {
      const transaction = createLocalTransaction(input, demoUserId, now);
      return { ...transaction, id: `${transaction.id}-${index.toString(36)}` };
    });
    const timestamp = now.toISOString();
    const contributions = contributionInputs.map((input, index): WealthContribution => ({ id: `${newId('contribution')}-${index.toString(36)}`, userId: demoUserId, ...input, createdAt: timestamp, updatedAt: timestamp }));
    dispatch({ type: 'addTransactions', transactions, contributions });
    return transactions;
  }, []);

  const updateTransaction = useCallback((id: string, updates: UpdateTransactionInput) => dispatch({ type: 'updateTransaction', id, updates }), []);
  const deleteTransaction = useCallback((id: string) => dispatch({ type: 'deleteTransaction', id }), []);

  /** Save one transfer after validating the dated balance and account types. */
  const addCardRepayment = useCallback((cardAccountId: string, payingAccountId: string, amount: string, date: string) => {
    const card = accounts.find((item) => item.id === cardAccountId && item.type === 'credit_card');
    const payer = accounts.find((item) => item.id === payingAccountId && (item.type === 'cash' || item.type === 'bank'));
    if (!card || !payer || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > getDeviceDateKey()) return 'Choose a card, a paying account and a valid date.';
    try { amount = roundCurrency(amount, state.currencySettings?.accountCurrency ?? 'SGD'); } catch { return 'Enter a valid repayment amount above zero.'; }
    const position = linkedCardDebt(state.positions, card.id) ?? cardDebtPositions([card], state.positions)[0];
    if (!position) return 'Add current balance before recording a repayment.';
    const saved = state.snapshots.filter((item) => item.wealthPositionId === position.id);
    const history = cardDebtHistory(card, position, saved, transactions, state.cardRepayments, date);
    if (!history.length) return 'Add current balance before recording a repayment.';
    const error = repaymentError(Number(amount), Number(history.at(-1)?.amount ?? 0));
    if (error) return error;
    const timestamp = new Date().toISOString();
    dispatch({ type: 'addCardRepayment', repayment: { id: newId('repayment'), cardAccountId, payingAccountId, amount: Number(amount).toFixed(2), date, createdAt: timestamp, updatedAt: timestamp } });
    return null;
  }, [accounts, state.positions, state.snapshots, state.cardRepayments, transactions, state.currencySettings]);
  /** Revalidate an edited repayment without counting its old amount twice. */
  const updateCardRepayment = useCallback((id: string, payingAccountId: string, amount: string, date: string) => {
    const existing = state.cardRepayments.find((item) => item.id === id);
    const card = accounts.find((item) => item.id === existing?.cardAccountId && item.type === 'credit_card');
    const payer = accounts.find((item) => item.id === payingAccountId && (item.type === 'cash' || item.type === 'bank'));
    if (!existing || !card || !payer || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > getDeviceDateKey()) return 'Choose a paying account and a valid date.';
    try { amount = roundCurrency(amount, state.currencySettings?.accountCurrency ?? 'SGD'); } catch { return 'Enter a valid repayment amount above zero.'; }
    const position = linkedCardDebt(state.positions, card.id) ?? cardDebtPositions([card], state.positions)[0];
    if (!position) return 'Add current balance before recording a repayment.';
    const saved = state.snapshots.filter((item) => item.wealthPositionId === position.id);
    const history = cardDebtHistory(card, position, saved, transactions, state.cardRepayments.filter((item) => item.id !== id), date);
    if (!history.length) return 'Add current balance before recording a repayment.';
    const error = repaymentError(Number(amount), Number(history.at(-1)?.amount ?? 0));
    if (error) return error;
    dispatch({ type: 'updateCardRepayment', repayment: { ...existing, payingAccountId, amount: Number(amount).toFixed(2), date, updatedAt: new Date().toISOString() } });
    return null;
  }, [accounts, state.positions, state.snapshots, state.cardRepayments, transactions, state.currencySettings]);
  const deleteCardRepayment = useCallback((id: string) => dispatch({ type: 'deleteCardRepayment', id }), []);

  /** Save a dated correction, creating a stored card debt for an older card when needed. */
  const correctCardDebt = useCallback((cardAccountId: string, amount: string, date: string) => {
    const card = accounts.find((item) => item.id === cardAccountId && item.type === 'credit_card');
    const value = Number(amount);
    if (!card || !/^\d+(?:\.\d{1,2})?$/.test(amount) || !Number.isFinite(value) || value < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > getDeviceDateKey()) return 'Enter a valid amount and date.';
    const timestamp = new Date().toISOString();
    const linked = linkedCardDebt(state.positions, cardAccountId);
    if (!linked && card.trackBalance === false) return 'This account is excluded from balance tracking.';
    const position: WealthPosition = linked ?? {
      ...cardDebtPositions([card], state.positions)[0], id: newId('position'), createdAt: timestamp, updatedAt: timestamp,
    };
    const snapshot: WealthPositionSnapshot = {
      id: newId('snapshot'), userId: demoUserId, wealthPositionId: position.id,
      valueDate: date, amount: value.toFixed(2), createdAt: timestamp, updatedAt: timestamp,
    };
    if (linked) dispatch({ type: 'addSnapshot', snapshot });
    else dispatch({ type: 'addPosition', position, snapshot });
    return null;
  }, [accounts, state.positions]);

  const duplicateTransaction = useCallback(
    (id: string) => {
      const source = transactions.find((transaction) => transaction.id === id);
      if (!source) return null;
      const copy = createLocalTransaction(
        {
          categoryId: source.categoryId,
          accountId: source.accountId,
          description: source.description,
          amount: source.amount,
          originalAmount: source.originalAmount,
          originalCurrency: source.originalCurrency,
          date: source.date,
          transactionType: source.transactionType,
          tagIds: [...source.tagIds],
        },
        demoUserId,
      );
      dispatch({ type: 'addTransaction', transaction: copy });
      return copy;
    },
    [transactions],
  );

  const addCategory = useCallback((input: CreateCategoryInput) => {
    const category: Category = {
      id: `local-category-${Date.now()}`,
      userId: demoUserId,
      isDefault: false,
      createdAt: new Date().toISOString(),
      ...input,
    };
    dispatch({ type: 'addCategory', category });
    return category;
  }, []);

  const updateCategory = useCallback((id: string, updates: UpdateCategoryInput) => dispatch({ type: 'updateCategory', id, updates }), []);
  const deleteCategory = useCallback((id: string) => dispatch({ type: 'deleteCategory', id }), []);

  const addTag = useCallback((name: string) => {
    const timestamp = new Date().toISOString();
    const tag: Tag = { id: `local-tag-${Date.now()}`, userId: demoUserId, name: name.trim(), usageCount: 0, createdAt: timestamp, updatedAt: timestamp };
    dispatch({ type: 'addTag', tag });
    return tag;
  }, []);

  const renameTag = useCallback((id: string, name: string) => dispatch({ type: 'renameTag', id, name: name.trim() }), []);
  const deleteTag = useCallback((id: string) => dispatch({ type: 'deleteTag', id }), []);

  const addAccount = useCallback((input: CreateAccountInput, openingDebtAmount?: string) => {
    const timestamp = new Date().toISOString();
    const account: Account = {
      id: newId('account'),
      userId: demoUserId,
      name: input.name.trim(),
      type: input.type,
      color: input.color,
      lastFour: input.lastFour || null,
      isDefault: false,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    dispatch({ type: 'addAccount', account });
    const owed = Number(openingDebtAmount);
    if (input.type === 'credit_card' && openingDebtAmount?.trim() && Number.isFinite(owed) && owed >= 0) {
      const position: WealthPosition = {
        id: newId('position'), userId: demoUserId, name: account.name, positionKind: 'liability', positionType: 'credit_card',
        liquidityClass: 'liquid', restrictionType: 'none', includeInFi: false, isEmergencyFund: false,
        currency: state.currencySettings?.accountCurrency ?? 'SGD', interestRate: null, monthlyPayment: null, nextPaymentDate: null,
        originalPrincipal: owed.toFixed(2), linkedAccountId: account.id, isArchived: false, archivedAt: null,
        latestSnapshot: null, createdAt: timestamp, updatedAt: timestamp,
      };
      dispatch({ type: 'addPosition', position, snapshot: {
        id: newId('snapshot'), userId: demoUserId, wealthPositionId: position.id,
        valueDate: getDeviceDateKey(), amount: owed.toFixed(2), createdAt: timestamp, updatedAt: timestamp,
      } });
    }
    return account;
  }, [state.currencySettings]);

  const updateAccount = useCallback((id: string, updates: UpdateAccountInput) => dispatch({ type: 'updateAccount', id, updates }), []);
  // Moves the account's transactions (and the default flag) to `moveTo` first when it needs a successor.
  const deleteAccount = useCallback((id: string, moveTo?: string | null) => {
    if (state.cardRepayments.some((item) => item.cardAccountId === id || item.payingAccountId === id)) return false;
    if (state.accountTransfers.some((item) => item.fromAccountId === id || item.toAccountId === id)) return false;
    if (state.positions.some((item) => !item.isArchived && item.positionType === 'credit_card' && item.linkedAccountId === id)) return false;
    const now = new Date().toISOString();
    const result = deleteAccountMoving(accounts, transactions, id, moveTo, now, state.recurringRules.map((rule) => rule.template.accountId));
    if (!result) return false;
    // The Wealth balance that follows this account goes with it (owner, 29 Nov 2026): before, it
    // stayed behind as a manual item, so a deleted account still showed in Wealth.
    for (const position of state.positions.filter((item) => item.linkedAccountId === id)) dispatch({ type: 'deletePosition', id: position.id });
    // A line in Wealth's Recent updates says it was deleted (owner, 1 Dec 2026), like a deleted card.
    const deleted = accounts.find((item) => item.id === id);
    if (deleted) {
      const isCard = deleted.type === 'credit_card';
      dispatch({ type: 'addClosedCardRecord', position: {
        id: newId('position'), userId: demoUserId, name: deleted.name, positionKind: isCard ? 'liability' : 'asset', positionType: isCard ? 'credit_card' : 'cash',
        liquidityClass: 'liquid', restrictionType: 'none', includeInFi: false, isEmergencyFund: false,
        currency: state.currencySettings?.accountCurrency ?? 'SGD', linkedAccountId: null,
        interestRate: null, monthlyPayment: null, nextPaymentDate: null, originalPrincipal: null,
        isArchived: true, archivedAt: now, closedAs: isCard ? 'card_deleted' : 'account_deleted', latestSnapshot: null, createdAt: now, updatedAt: now,
      } });
    }
    // Rules follow their transactions, so no future copy is ever recorded on the deleted account.
    const recurringRules = moveTo
      ? state.recurringRules.map((rule) => (rule.template.accountId === id ? { ...rule, template: { ...rule.template, accountId: moveTo }, updatedAt: now } : rule))
      : state.recurringRules;
    dispatch({ type: 'applyAccountDeletion', accounts: result.accounts, transactions: result.transactions, recurringRules });
    return true;
  }, [accounts, transactions, state.recurringRules, state.positions, state.cardRepayments, state.accountTransfers, state.currencySettings]);
  const setDefaultAccount = useCallback((id: string) => {
    const timestamp = new Date().toISOString();
    if (!accounts.some((account) => account.id === id)) return;
    dispatch({
      type: 'applyAccountDeletion',
      accounts: accounts.map((account) => (account.isDefault === (account.id === id) ? account : { ...account, isDefault: account.id === id, updatedAt: timestamp })),
      transactions,
    });
  }, [accounts, transactions]);
  const setEssentialCategoryIds = useCallback((ids: string[]) => dispatch({ type: 'setEssentialCategoryIds', ids }), []);

  const addPosition = useCallback((input: CreateWealthPositionInput, first: CreateWealthSnapshotInput) => {
    const timestamp = new Date().toISOString();
    const position: WealthPosition = {
      interestRate: null, monthlyPayment: null, nextPaymentDate: null, originalPrincipal: null,
      ...input,
      id: newId('position'), userId: demoUserId, isArchived: false, archivedAt: null, latestSnapshot: null, createdAt: timestamp, updatedAt: timestamp,
    };
    const snapshot: WealthPositionSnapshot = { id: newId('snapshot'), userId: demoUserId, wealthPositionId: position.id, ...first, createdAt: timestamp, updatedAt: timestamp };
    dispatch({ type: 'addPosition', position, snapshot });
    return position;
  }, []);

  const updatePosition = useCallback((id: string, updates: UpdateWealthPositionInput) => {
    const current = state.positions.find((position) => position.id === id);
    // Unlinking or switching accounts keeps today's value as the new starting balance, and the old
    // account's automatic balance stays off so the money is not counted twice.
    if (current?.linkedAccountId && 'linkedAccountId' in updates && updates.linkedAccountId !== current.linkedAccountId) {
      freezeLinkedValues([id]);
      // The old account counts again by itself, from zero now: its past money stays in this balance.
      dispatch({ type: 'updateAccount', id: current.linkedAccountId, updates: { trackBalance: true, balanceFrom: new Date().toISOString() } });
    }
    dispatch({ type: 'updatePosition', id, updates });
  }, [state.positions, freezeLinkedValues]);
  const archivePosition = useCallback((id: string) => {
    const linkedAccountId = state.positions.find((position) => position.id === id)?.linkedAccountId;
    if (linkedAccountId) {
      freezeLinkedValues([id]);
      // The archived balance takes the past money with it; anything logged from now on counts again.
      dispatch({ type: 'updateAccount', id: linkedAccountId, updates: { trackBalance: true, balanceFrom: new Date().toISOString() } });
      dispatch({ type: 'updatePosition', id, updates: { linkedAccountId: null } });
    }
    dispatch({ type: 'archivePosition', id });
  }, [state.positions, freezeLinkedValues]);

  // `from` and `to` are choice keys (`account:<id>` or `position:<id>`); a bare id is an account.
  const addAccountTransfer = useCallback((from: string, to: string, amount: string, date: string) => {
    const allowed = new Set<string>(transferChoices(accounts, state.positions, () => '').map((item) => item.key));
    const key = (end: string) => (end.includes(':') ? end : `account:${end}`);
    if ((from && !allowed.has(key(from))) || (to && !allowed.has(key(to)))) return 'Choose an account or a Wealth item.';
    let rounded: string;
    try { rounded = roundCurrency(amount, state.currencySettings?.accountCurrency ?? 'SGD'); } catch { return 'Enter an amount above zero.'; }
    const error = transferError(from && key(from), to && key(to), Number(rounded), date, getDeviceDateKey());
    if (error) return error;
    const timestamp = new Date().toISOString();
    const source = transferEndFields(from);
    const target = transferEndFields(to);
    dispatch({ type: 'addAccountTransfer', transfer: {
      id: newId('transfer'), fromAccountId: source.accountId, toAccountId: target.accountId, fromPositionId: source.positionId, toPositionId: target.positionId,
      amount: Number(rounded).toFixed(2), date, createdAt: timestamp, updatedAt: timestamp,
    } });
    return null;
  }, [accounts, state.positions, state.currencySettings]);
  const deleteAccountTransfer = useCallback((id: string) => dispatch({ type: 'deleteAccountTransfer', id }), []);

  /**
   * Archive a closed card's debt and mark why, so Wealth's Recent updates says "Card archived" or
   * "Card deleted". A card that never had a stored debt gets an archived record with no values.
   */
  const closeCardDebt = useCallback((card: Account, debt: WealthPosition | null | undefined, closedAs: 'card_archived' | 'card_deleted') => {
    if (debt) {
      // Archive before unlinking: an active unlinked card debt would get a new card account.
      dispatch({ type: 'archivePosition', id: debt.id });
      dispatch({ type: 'updatePosition', id: debt.id, updates: { linkedAccountId: null, closedAs } });
      return;
    }
    const timestamp = new Date().toISOString();
    dispatch({ type: 'addClosedCardRecord', position: {
      id: newId('position'), userId: demoUserId, name: card.name, positionKind: 'liability', positionType: 'credit_card',
      liquidityClass: 'less_liquid', restrictionType: 'none', includeInFi: false, isEmergencyFund: false,
      currency: state.currencySettings?.accountCurrency ?? 'SGD', linkedAccountId: null,
      interestRate: null, monthlyPayment: null, nextPaymentDate: null, originalPrincipal: null,
      isArchived: true, archivedAt: timestamp, closedAs, latestSnapshot: null, createdAt: timestamp, updatedAt: timestamp,
    } });
  }, [state.currencySettings]);

  /**
   * Move an item between Assets and Debts. A row that follows a cash or bank account becomes a
   * separate item with today's value, and the account stops counting by itself, so the money is
   * not counted twice (owner, 29 Nov 2026). The account stays for its transactions.
   */
  const movePositionKind = useCallback((id: string, toType?: WealthPositionType) => {
    const shown = balancePositions.find((position) => position.id === id);
    if (!shown || !canMovePositionKind(shown)) return;
    const accountId = shown.linkedAccountId;
    if (!accountId) return dispatch({ type: 'movePositionKind', id, toType });
    const today = getDeviceDateKey();
    const amount = latestSnapshotByPosition(balanceSnapshots, today).get(id)?.amount ?? '0.00';
    const timestamp = new Date().toISOString();
    let positionId = id;
    if (isAccountBalancePosition(shown)) {
      // An automatic balance is not stored yet: save it as an item first.
      positionId = newId('position');
      const { id: _virtual, ...rest } = shown;
      dispatch({ type: 'addPosition', position: { ...rest, id: positionId, linkedAccountId: null, createdAt: timestamp, updatedAt: timestamp }, snapshot: { id: newId('snapshot'), userId: demoUserId, wealthPositionId: positionId, valueDate: today, amount, createdAt: timestamp, updatedAt: timestamp } });
    } else {
      dispatch({ type: 'addSnapshot', snapshot: { id: newId('snapshot'), userId: demoUserId, wealthPositionId: id, valueDate: today, amount, createdAt: timestamp, updatedAt: timestamp } });
      dispatch({ type: 'updatePosition', id, updates: { linkedAccountId: null } });
    }
    dispatch({ type: 'updateAccount', id: accountId, updates: { trackBalance: false } });
    dispatch({ type: 'movePositionKind', id: positionId, toType });
  }, [balancePositions, balanceSnapshots]);
  const deletePosition = useCallback((id: string) => {
    // A row that follows an account or card is removed by deleting that account or card instead.
    if (state.positions.find((position) => position.id === id)?.linkedAccountId) return;
    dispatch({ type: 'deletePosition', id });
  }, [state.positions]);

  const archiveCard = useCallback((cardAccountId: string, target: { debtId: string } | { newDebtName: string } | null) => {
    const card = accounts.find((item) => item.id === cardAccountId && item.type === 'credit_card');
    if (!card) return 'This card no longer exists.';
    const today = getDeviceDateKey();
    const timestamp = new Date().toISOString();
    const debt = linkedCardDebt(state.positions, cardAccountId);
    const values = latestSnapshotByPosition(balanceSnapshots, today);
    const owed = Number(values.get(debt?.id ?? `${CARD_POSITION_PREFIX}${cardAccountId}`)?.amount ?? 0);
    if (owed > 0 && target) {
      if ('newDebtName' in target) {
        const name = target.newDebtName.replace(/\s+/g, ' ').trim();
        if (!name) return 'Name the new debt.';
        addPosition({
          name, positionKind: 'liability', positionType: 'loan', liquidityClass: 'less_liquid', restrictionType: 'none',
          includeInFi: false, isEmergencyFund: false, currency: state.currencySettings?.accountCurrency ?? 'SGD',
        }, { valueDate: today, amount: owed.toFixed(2) });
      } else {
        const into = state.positions.find((item) => item.id === target.debtId && !item.isArchived && item.positionKind === 'liability');
        if (!into) return 'Choose a debt.';
        const current = Number(values.get(into.id)?.amount ?? 0);
        dispatch({ type: 'addSnapshot', snapshot: { id: newId('snapshot'), userId: demoUserId, wealthPositionId: into.id, valueDate: today, amount: (current + owed).toFixed(2), createdAt: timestamp, updatedAt: timestamp } });
      }
    }
    // The stored debt keeps its history: it is archived and no longer follows the card.
    closeCardDebt(card, debt, 'card_archived');
    dispatch({ type: 'updateAccount', id: cardAccountId, updates: { archivedAt: timestamp } });
    return null;
  }, [accounts, state.positions, state.currencySettings, balanceSnapshots, addPosition, closeCardDebt]);

  const deleteCard = useCallback((cardAccountId: string, moveTo: string | null) => {
    const card = accounts.find((item) => item.id === cardAccountId && item.type === 'credit_card');
    if (!card) return false;
    const now = new Date().toISOString();
    // "Delete them too" removes the card's transactions and repeats first, so nothing needs moving.
    const remaining = moveTo ? transactions : transactions.filter((item) => item.accountId !== cardAccountId);
    const rules = moveTo ? state.recurringRules : state.recurringRules.filter((rule) => rule.template.accountId !== cardAccountId);
    const result = deleteAccountMoving(accounts, remaining, cardAccountId, moveTo, now, rules.map((rule) => rule.template.accountId));
    if (!result) return false;
    closeCardDebt(card, linkedCardDebt(state.positions, cardAccountId), 'card_deleted');
    if (!moveTo) dispatch({ type: 'removeCardRecords', cardAccountId });
    // Repayments only make sense against this card, so they go with it either way.
    for (const repayment of state.cardRepayments.filter((item) => item.cardAccountId === cardAccountId)) dispatch({ type: 'deleteCardRepayment', id: repayment.id });
    const recurringRules = moveTo
      ? rules.map((rule) => (rule.template.accountId === cardAccountId ? { ...rule, template: { ...rule.template, accountId: moveTo }, updatedAt: now } : rule))
      : rules;
    dispatch({ type: 'applyAccountDeletion', accounts: result.accounts, transactions: result.transactions, recurringRules });
    return true;
  }, [accounts, transactions, state.recurringRules, state.positions, state.cardRepayments, closeCardDebt]);

  const adoptAccountBalance = useCallback((position: WealthPosition, balance: CreateWealthSnapshotInput) => {
    if (!isAccountBalancePosition(position) || !position.linkedAccountId) return position;
    return addPosition({
      name: position.name, positionKind: 'asset', positionType: 'cash', liquidityClass: 'liquid', restrictionType: 'none',
      includeInFi: false, isEmergencyFund: false, currency: state.currencySettings?.accountCurrency ?? 'SGD', linkedAccountId: position.linkedAccountId,
    }, balance);
  }, [addPosition, state.currencySettings]);

  const addSnapshot = useCallback((positionId: string, input: CreateWealthSnapshotInput) => {
    const timestamp = new Date().toISOString();
    const snapshot: WealthPositionSnapshot = { id: newId('snapshot'), userId: demoUserId, wealthPositionId: positionId, ...input, createdAt: timestamp, updatedAt: timestamp };
    dispatch({ type: 'addSnapshot', snapshot });
    return snapshot;
  }, []);

  const deleteSnapshot = useCallback((id: string) => dispatch({ type: 'deleteSnapshot', id }), []);

  const addContribution = useCallback((input: CreateWealthContributionInput) => {
    const timestamp = new Date().toISOString();
    const contribution: WealthContribution = { id: newId('contribution'), userId: demoUserId, ...input, createdAt: timestamp, updatedAt: timestamp };
    dispatch({ type: 'addContribution', contribution });
    return contribution;
  }, []);

  const deleteContribution = useCallback((id: string) => dispatch({ type: 'deleteContribution', id }), []);
  // Saving retires old amount ceilings; restored records stay intact until explicitly saved.
  const setRetirementPlan = useCallback((plan: RetirementPlan | null) => dispatch({ type: 'setRetirementPlan', plan: plan ? withMobileSalaryAssumptions(plan) : null }), []);

  const addRecurringTransaction = useCallback((input: CreateTransactionInput, frequency: RecurringFrequency, endDate: string | null, firstRepeatDate: string | null = null) => {
    const now = new Date().toISOString();
    const rule = createRecurringRule(input, frequency, endDate, newId('recurring'), now, firstRepeatDate);
    const transaction = createLocalTransaction({ ...input, recurringId: rule.id }, demoUserId);
    dispatch({ type: 'addTransaction', transaction });
    dispatch({ type: 'addRecurringRule', rule });
    // A start date in the past may already have later copies due.
    dispatch({ type: 'runRecurring', today: getDeviceDateKey() });
    return { transaction, rule };
  }, []);
  const updateRecurringRule = useCallback((rule: RecurringRule) => {
    dispatch({ type: 'updateRecurringRule', rule });
    dispatch({ type: 'runRecurring', today: getDeviceDateKey() });
  }, []);
  const deleteRecurringRule = useCallback((id: string) => dispatch({ type: 'deleteRecurringRule', id }), []);

  const exportRecords = useCallback((): Records => ({
    categories: state.categories,
    accounts: state.accounts,
    transactions: state.transactions,
    tags: state.tags,
    positions: state.positions,
    snapshots: state.snapshots,
    contributions: state.contributions,
    retirementPlan: state.retirementPlan,
    essentialCategoryIds: state.essentialCategoryIds,
    recurringRules: state.recurringRules,
    cardRepayments: state.cardRepayments,
    accountTransfers: state.accountTransfers,
    currencySettings: state.currencySettings,
  }), [state.accountTransfers, state.categories, state.accounts, state.transactions, state.tags, state.positions, state.snapshots, state.contributions, state.retirementPlan, state.essentialCategoryIds, state.recurringRules, state.cardRepayments, state.currencySettings]);

  const replaceRecords = useCallback(async (records: Records) => {
    // Restored rows keep their own dates; the seed marker moves to today so the calendar
    // refresh never re-dates them as if they were demo rows from an older month. A backup with
    // no demo rows at all is the person's own dataset, so it is marked fresh: otherwise the next
    // launch would treat it as an old demo generation and add the sample ledger to it.
    const seededOn = hasDemoTransactions(records.transactions) ? getDeviceDateKey() : FRESH_DATASET;
    // Backups made before recurring rules existed have none.
    const recurringRules = Array.isArray(records.recurringRules) ? records.recurringRules : [];
    const cardRepayments = restoreCardRepayments(records.cardRepayments);
    const accountTransfers = restoreAccountTransfers(records.accountTransfers);
    const payload = { ...records, currencySettings: restoreCurrencySettings(records.currencySettings), recurringRules, cardRepayments, accountTransfers, seededOn };
    await persistence.save(payload);
    dispatch({ type: 'hydrate', payload });
  }, [persistence]);

  const clearDemoData = useCallback(async () => {
    await persistence.clear(DEMO_STORAGE_KEYS).catch(() => undefined);
    dispatch({ type: 'hydrate', payload: seedState() });
    dispatch({ type: 'notify', message: 'Demo data loaded.', tone: 'success' });
  }, [persistence]);

  const startFresh = useCallback(async () => {
    await persistence.clear(DEMO_STORAGE_KEYS).catch(() => undefined);
    dispatch({ type: 'hydrate', payload: freshState() });
  }, [persistence]);

  const status = useMemo<FireBuddyStatus>(() => ({ hydrated: state.hydrated, notification: state.notification, dismissNotification, loadFailed, retryLoad }), [state.hydrated, state.notification, dismissNotification, loadFailed, retryLoad]);

  const value = useMemo<FireBuddyStore>(
    () => ({
      ...recordsState,
      balanceSnapshots,
      balancePositions,
      adoptAccountBalance,
      setCurrencySettings,
      demoMode: true,
      profile: demoProfile,
      addTransaction,
      addTransactions,
      updateTransaction,
      deleteTransaction,
      duplicateTransaction,
      addCardRepayment,
      updateCardRepayment,
      deleteCardRepayment,
      correctCardDebt,
      addAccountTransfer,
      deleteAccountTransfer,
      archiveCard,
      deleteCard,
      addCategory,
      updateCategory,
      deleteCategory,
      addTag,
      renameTag,
      deleteTag,
      addAccount,
      updateAccount,
      setDefaultAccount,
      deleteAccount,
      setEssentialCategoryIds,
      exportRecords,
      replaceRecords,
      getCategoryById,
      getAccountById,
      addPosition,
      updatePosition,
      archivePosition,
      movePositionKind,
      deletePosition,
      addSnapshot,
      deleteSnapshot,
      addContribution,
      deleteContribution,
      setRetirementPlan,
      addRecurringTransaction,
      updateRecurringRule,
      deleteRecurringRule,
      notify,
      dismissNotification,
      clearDemoData,
      startFresh,
      isFreshDataset: recordsState.seededOn === FRESH_DATASET,
    }),
    [recordsState, setCurrencySettings, balanceSnapshots, balancePositions, adoptAccountBalance, addTransaction, addTransactions, updateTransaction, deleteTransaction, duplicateTransaction, addCardRepayment, updateCardRepayment, deleteCardRepayment, correctCardDebt, addAccountTransfer, deleteAccountTransfer, archiveCard, deleteCard, addCategory, updateCategory, deleteCategory, addTag, renameTag, deleteTag, addAccount, updateAccount, deleteAccount, setDefaultAccount, setEssentialCategoryIds, exportRecords, replaceRecords, getCategoryById, getAccountById, addPosition, updatePosition, archivePosition, movePositionKind, deletePosition, addSnapshot, deleteSnapshot, addContribution, deleteContribution, setRetirementPlan, addRecurringTransaction, updateRecurringRule, deleteRecurringRule, notify, dismissNotification, clearDemoData, startFresh],
  );

  return <StoreStatusContext.Provider value={status}><StoreContext.Provider value={value}>{children}</StoreContext.Provider></StoreStatusContext.Provider>;
}

/** Read launch readiness and toast status without subscribing to financial record edits. */
export function useFireBuddyStatus() {
  const context = useContext(StoreStatusContext);
  if (!context) throw new Error('useFireBuddyStatus must be used within FireBuddyStoreProvider');
  return context;
}

export function useFireBuddy() {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useFireBuddy must be used within FireBuddyStoreProvider');
  }
  return context;
}
