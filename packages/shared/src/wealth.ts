import { cpfContributionsSince } from './cpf-projection';
import { calculateDebtPayoff, requiredPaymentForTarget } from './debt';
import { formatShortMonthLabel, getDeviceDateKey } from './format';
import { formatMoney } from './region';
import type {
  Account,
  CreateWealthPositionInput,
  FirePathPoint,
  Transaction,
  WealthContribution,
  WealthPosition,
  WealthPositionSnapshot,
  WealthPositionType,
} from './types';

/**
 * Pure balance-sheet helpers shared by the web Wealth page and the mobile Wealth screen.
 * Everything here reads positions and their dated snapshots; nothing touches storage or UI.
 */

export const wealthTypeLabels: Record<WealthPositionType, string> = {
  cash: 'Cash',
  investment: 'Investment',
  property: 'Property',
  cpf: 'CPF',
  mortgage: 'Mortgage',
  loan: 'Loan',
  credit_card: 'Credit card',
  other: 'Other',
};

export const assetPositionTypes: readonly WealthPositionType[] = ['cash', 'investment', 'property', 'cpf', 'other'];
export const liabilityPositionTypes: readonly WealthPositionType[] = ['mortgage', 'loan', 'credit_card', 'other'];

/**
 * Whether an item keyed into the wrong list can be moved between assets and debts (owner, 28 Nov
 * 2026). Rows that follow an account or a card, and CPF, always belong where they are.
 */
export function canMovePositionKind(position: Pick<WealthPosition, 'linkedAccountId' | 'positionType'>): boolean {
  // Every item can move except a card, whose balance is always what is owed on the card (owner, 29 Nov 2026).
  return !(position.positionType === 'credit_card' && position.linkedAccountId);
}

/**
 * The types an item can take when it moves to the other list, chosen in the Move pop up (owner,
 * 1 Dec 2026). A credit card debt gets its own card in Accounts, as when a card debt is added in
 * Wealth. CPF needs its CPF account, so it is not offered.
 */
export function moveTargetTypes(fromKind: WealthPosition['positionKind']): readonly WealthPositionType[] {
  return fromKind === 'asset' ? ['mortgage', 'loan', 'credit_card', 'other'] : ['cash', 'investment', 'property', 'other'];
}

/**
 * The changes that move an item to the other list. Its values and history stay. It takes `toType`
 * on the new side ("Other" when not given or not allowed), and settings that only fit the old side
 * are cleared: FI and emergency fund flags for a debt, loan terms for an asset.
 */
export function movedPositionKindChanges(position: Pick<WealthPosition, 'positionKind'>, toType: WealthPositionType = 'other'): Partial<CreateWealthPositionInput> {
  const type = moveTargetTypes(position.positionKind).includes(toType) ? toType : 'other';
  const other = { positionType: type, ...classifyWealthPosition(type, false) };
  return position.positionKind === 'asset'
    ? { ...other, positionKind: 'liability', includeInFi: false, isEmergencyFund: false, retirementAccount: null, cpfAccount: null }
    : { ...other, positionKind: 'asset', includeInFi: false, isEmergencyFund: false, interestRate: null, monthlyPayment: null, nextPaymentDate: null, originalPrincipal: null, payoffTargetMonth: null };
}

/** The classification columns implied by a type and the locked flag. CPF is always locked. */
export function classifyWealthPosition(positionType: WealthPositionType, locked: boolean): Pick<CreateWealthPositionInput, 'liquidityClass' | 'restrictionType'> {
  if (positionType === 'cpf') return { liquidityClass: 'restricted', restrictionType: 'cpf' };
  if (locked) return { liquidityClass: 'restricted', restrictionType: 'other_restricted' };
  return { liquidityClass: positionType === 'cash' || positionType === 'credit_card' ? 'liquid' : 'less_liquid', restrictionType: 'none' };
}

export function isLockedPosition(position: WealthPosition) {
  return position.positionType === 'cpf' || position.restrictionType !== 'none' || position.liquidityClass === 'restricted';
}

/** The newest snapshot per position dated on or before `asOf` (all snapshots when omitted). */
/**
 * Each position's latest value on or before `asOf`. Two values on the same date resolve to the one
 * saved last (by `updatedAt`, then `createdAt`, then list order), so editing a balance twice in a
 * day shows the newer figure instead of snapping back to the first.
 */
export function latestSnapshotByPosition(snapshots: readonly WealthPositionSnapshot[], asOf?: string) {
  const result = new Map<string, WealthPositionSnapshot>();
  snapshots
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !asOf || item.valueDate <= asOf)
    .sort((a, b) => b.item.valueDate.localeCompare(a.item.valueDate)
      || (b.item.updatedAt ?? '').localeCompare(a.item.updatedAt ?? '')
      || (b.item.createdAt ?? '').localeCompare(a.item.createdAt ?? '')
      || b.index - a.index)
    .forEach(({ item }) => {
      if (!result.has(item.wealthPositionId)) result.set(item.wealthPositionId, item);
    });
  return result;
}

/**
 * One value per position per date, keeping the one saved last (the same rule as
 * `latestSnapshotByPosition`). Cleans up duplicates saved before re-saving a date replaced it.
 * Returns the same array when there is nothing to remove.
 */
export function dedupeSameDaySnapshots<T extends WealthPositionSnapshot>(snapshots: readonly T[]): readonly T[] {
  const keep = new Map<string, { item: T; index: number }>();
  snapshots.forEach((item, index) => {
    const key = `${item.wealthPositionId}|${item.valueDate}`;
    const current = keep.get(key);
    const newer = !current
      || (item.updatedAt ?? '').localeCompare(current.item.updatedAt ?? '') > 0
      || ((item.updatedAt ?? '') === (current.item.updatedAt ?? '') && ((item.createdAt ?? '').localeCompare(current.item.createdAt ?? '') > 0
        || (item.createdAt ?? '') === (current.item.createdAt ?? '')));
    if (newer) keep.set(key, { item, index });
  });
  if (keep.size === snapshots.length) return snapshots;
  const kept = new Set([...keep.values()].map((entry) => entry.index));
  return snapshots.filter((_, index) => kept.has(index));
}

/** Whether a position can follow an account's transactions: cash assets only, for now (PRD 6.4.1). */
export function isLinkablePosition(position: Pick<WealthPosition, 'positionKind' | 'positionType'>) {
  return position.positionKind === 'asset' && position.positionType === 'cash';
}

/** Prefix of the ids of computed account-linked values, which are never stored. */
export const LINKED_VALUE_ID_PREFIX = 'linked:';

/**
 * The snapshots with account-linked balances filled in (PRD 6.4.1). For each active cash asset
 * linked to an account, every date up to `today` with a transaction on that account gets a
 * computed value: the latest entered balance on or before that date, plus income and minus
 * expenses on the account that the balance does not already include. A balance includes the
 * transactions dated before it, and those on its own date that were saved before it; one saved
 * later the same day still counts, so an expense logged after linking or after typing a balance
 * moves the value straight away. Transactions before the first entered balance are ignored.
 * Nothing is stored: pass the result to `summariseWealth`, `latestSnapshotByPosition` and
 * `buildActualPath` so every screen reads the same value. Returns `snapshots` unchanged when
 * nothing is linked.
 */
export function withLinkedBalances(
  positions: readonly WealthPosition[],
  snapshots: readonly WealthPositionSnapshot[],
  transactions: readonly (Pick<Transaction, 'accountId' | 'date' | 'amount' | 'transactionType'> & { createdAt?: string })[],
  today: string,
): readonly WealthPositionSnapshot[] {
  const linked = positions.filter((item) => !item.isArchived && item.linkedAccountId && isLinkablePosition(item));
  if (!linked.length) return snapshots;
  const computed: WealthPositionSnapshot[] = [];
  for (const position of linked) {
    const entered = dedupeSameDaySnapshots(snapshots.filter((item) => item.wealthPositionId === position.id))
      .slice()
      .sort((a, b) => a.valueDate.localeCompare(b.valueDate));
    if (!entered.length) continue;
    const moves = transactions
      .filter((item) => item.accountId === position.linkedAccountId && item.date <= today && item.date >= entered[0].valueDate)
      .sort((a, b) => a.date.localeCompare(b.date));
    // One pass over the dated moves: the running change restarts whenever a later entered balance
    // becomes the base, so the cost grows with the ledger instead of dates × transactions.
    let baseIndex = -1;
    let base = entered[0];
    let savedAt = '';
    let change = 0;
    let counted = 0;
    let stamp = '';
    for (let start = 0; start < moves.length;) {
      const date = moves[start].date;
      let end = start;
      while (end < moves.length && moves[end].date === date) end += 1;
      let next = baseIndex;
      while (next + 1 < entered.length && entered[next + 1].valueDate <= date) next += 1;
      if (next !== baseIndex) {
        baseIndex = next;
        base = entered[next];
        savedAt = base.updatedAt ?? base.createdAt ?? '';
        change = 0;
        counted = 0;
        stamp = savedAt;
      }
      for (let index = start; index < end; index += 1) {
        const item = moves[index];
        if (item.date === base.valueDate && !((item.createdAt ?? '') > savedAt)) continue;
        change += (item.transactionType === 'income' ? 1 : -1) * (Number(item.amount) || 0);
        counted += 1;
        // Stamped no earlier than the newest counted transaction, so on a balance's own date the
        // computed value (which adds the later entries) wins over the entered one.
        if ((item.createdAt ?? '') > stamp) stamp = item.createdAt!;
      }
      start = end;
      if (!counted) continue;
      computed.push({
        ...base,
        id: `${LINKED_VALUE_ID_PREFIX}${position.id}:${date}`,
        valueDate: date,
        amount: (Number(base.amount) + change).toFixed(2),
        updatedAt: stamp,
      });
    }
  }
  return computed.length ? [...snapshots, ...computed] : snapshots;
}

/** Prefix of the ids of computed CPF-from-salary values, which are never stored. */
export const CPF_SALARY_ID_PREFIX = 'cpf-salary:';

/** What salary added to one CPF line since its latest entered balance. */
export interface CpfSalaryAddition {
  amount: number;
  /** The entered balance's date the count starts from. */
  since: string;
  months: number;
}

/**
 * CPF from salary for each active, tagged CPF line in Wealth (PRD 6.4.2): the contributions for
 * every month from its latest entered balance's month up to this month, from the plan's gross pay.
 * Lines without an entered balance get nothing. Keyed by position id.
 */
export function cpfSalaryAdditions(
  positions: readonly WealthPosition[],
  snapshots: readonly WealthPositionSnapshot[],
  plan: Parameters<typeof cpfContributionsSince>[0] | null | undefined,
  today: string,
): Map<string, CpfSalaryAddition> {
  const result = new Map<string, CpfSalaryAddition>();
  if (!plan?.pay || !(plan.pay.grossMonthly > 0)) return result;
  const cpf = positions.filter((item) => !item.isArchived && item.positionKind === 'asset' && item.positionType === 'cpf' && item.cpfAccount);
  if (!cpf.length) return result;
  const latest = latestSnapshotByPosition(snapshots.filter((item) => !item.id.startsWith(CPF_SALARY_ID_PREFIX)), today);
  for (const position of cpf) {
    const base = latest.get(position.id);
    if (!base) continue;
    const added = cpfContributionsSince(plan, base.valueDate, today);
    const amount = Math.round(added[position.cpfAccount!] * 100) / 100;
    if (amount > 0) result.set(position.id, { amount, since: base.valueDate, months: added.months });
  }
  return result;
}

/**
 * The snapshots with each CPF line's salary contributions added as a computed value dated today
 * (PRD 6.4.2). Nothing is stored; entering a new balance restarts the count. Returns `snapshots`
 * unchanged when nothing is added.
 */
export function withCpfFromSalary(
  positions: readonly WealthPosition[],
  snapshots: readonly WealthPositionSnapshot[],
  plan: Parameters<typeof cpfContributionsSince>[0] | null | undefined,
  today: string,
): readonly WealthPositionSnapshot[] {
  const additions = cpfSalaryAdditions(positions, snapshots, plan, today);
  if (!additions.size) return snapshots;
  // An earlier computed value is never the base, and is replaced rather than repeated.
  const base = snapshots.filter((item) => !item.id.startsWith(CPF_SALARY_ID_PREFIX));
  snapshots = base;
  const latest = latestSnapshotByPosition(base, today);
  const computed = [...additions].map(([id, addition]): WealthPositionSnapshot => {
    const base = latest.get(id)!;
    return {
      ...base,
      id: `${CPF_SALARY_ID_PREFIX}${id}`,
      valueDate: today,
      amount: (Number(base.amount) + addition.amount).toFixed(2),
      // Later than the entered balance, so it wins when both are dated today.
      updatedAt: `${base.updatedAt ?? base.createdAt ?? ''}~cpf`,
    };
  });
  return [...snapshots, ...computed];
}

/** Prefix of the computed values of Wealth items changed by a transfer. Never stored. */
export const TRANSFER_VALUE_ID_PREFIX = 'transfer-value:';

/** The Wealth item sides of a transfer; an account side is handled with the account's balance. */
export interface WealthItemTransfer {
  fromPositionId?: string | null;
  toPositionId?: string | null;
  amount: string;
  date: string;
  createdAt: string;
}

/**
 * Money moved into or out of a Wealth item that does not follow an account (PRD 6.4.2; owner,
 * 29 Nov 2026). Each transfer dated from the item's latest entered value changes it: into an asset
 * adds, out of an asset takes away; into a debt pays it down, out of a debt adds to it. A newer
 * entered value replaces them, as with a linked account. `entered` are the stored values, which
 * set the starting date; `snapshots` may also hold computed ones (CPF from salary), which set the
 * starting amount. Nothing is stored.
 */
export function withTransferredValues(
  positions: readonly WealthPosition[],
  entered: readonly WealthPositionSnapshot[],
  snapshots: readonly WealthPositionSnapshot[],
  transfers: readonly WealthItemTransfer[],
  today: string,
): readonly WealthPositionSnapshot[] {
  if (!transfers.some((item) => item.fromPositionId || item.toPositionId)) return snapshots;
  const byId = new Map(positions.map((item) => [item.id, item]));
  const starts = latestSnapshotByPosition(entered, today);
  const changes = new Map<string, number>();
  for (const transfer of transfers) {
    if (transfer.date > today) continue;
    for (const [id, direction] of [[transfer.fromPositionId, -1], [transfer.toPositionId, 1]] as const) {
      const position = id ? byId.get(id) : undefined;
      const start = id ? starts.get(id) : undefined;
      if (!id || !position || position.isArchived || position.linkedAccountId || !start) continue;
      // Already inside the entered value: dated before it, or saved before it on the same day.
      if (transfer.date < start.valueDate || (transfer.date === start.valueDate && transfer.createdAt <= (start.updatedAt ?? start.createdAt ?? ''))) continue;
      const sign = position.positionKind === 'liability' ? -direction : direction;
      changes.set(id, (changes.get(id) ?? 0) + sign * Number(transfer.amount));
    }
  }
  if (!changes.size) return snapshots;
  const base = snapshots.filter((item) => !item.id.startsWith(TRANSFER_VALUE_ID_PREFIX));
  const latest = latestSnapshotByPosition(base, today);
  const computed = [...changes].flatMap(([id, change]): WealthPositionSnapshot[] => {
    const value = latest.get(id);
    if (!value) return [];
    const owed = byId.get(id)?.positionKind === 'liability';
    const amount = Number(value.amount) + change;
    return [{
      ...value,
      id: `${TRANSFER_VALUE_ID_PREFIX}${id}`,
      valueDate: today,
      // A debt paid past zero shows as cleared, never as money owed to you.
      amount: (owed ? Math.max(0, amount) : amount).toFixed(2),
      // Later than the value it starts from, so it wins when both are dated today.
      updatedAt: `${value.updatedAt ?? value.createdAt ?? ''}~transfer`,
    }];
  });
  return [...base, ...computed];
}

/** Prefix of the ids of automatic account balances, which are never stored. */
export const ACCOUNT_BALANCE_ID_PREFIX = 'account-balance:';

export function isAccountBalancePosition(position: Pick<WealthPosition, 'id'>) {
  return position.id.startsWith(ACCOUNT_BALANCE_ID_PREFIX);
}

/**
 * Automatic balances for accounts nothing in Wealth follows yet (PRD 6.4.1, item 5a): all income
 * minus all expenses on the account up to `today`, from zero, as a cash asset named after the
 * account. An account is skipped when an active Wealth balance follows it, when the user turned
 * its balance off (`trackBalance: false`, the demo data only), or when it has no transactions.
 * After `balanceFrom`, only transactions saved from that moment count. A hand-entered cash
 * asset with no link is separate money and does not stop accounts counting. Nothing is stored.
 */
export function accountBalances(
  accounts: readonly Pick<Account, 'id' | 'name' | 'trackBalance' | 'balanceFrom' | 'createdAt'>[],
  positions: readonly WealthPosition[],
  transactions: readonly (Pick<Transaction, 'accountId' | 'date' | 'amount' | 'transactionType'> & { createdAt?: string })[],
  today: string,
): { positions: WealthPosition[]; snapshots: WealthPositionSnapshot[] } {
  const result: { positions: WealthPosition[]; snapshots: WealthPositionSnapshot[] } = { positions: [], snapshots: [] };
  const followed = new Set(positions.filter((item) => !item.isArchived && item.linkedAccountId).map((item) => item.linkedAccountId));
  for (const account of accounts) {
    if (account.trackBalance === false || followed.has(account.id)) continue;
    const moves = new Map<string, number>();
    for (const transaction of transactions) {
      if (transaction.accountId !== account.id || transaction.date > today) continue;
      // Saved before the restart means already gone with the old balance. A record with no save
      // time falls back to its date, so one dated before the restart day never sneaks back in.
      if (account.balanceFrom && (transaction.createdAt ?? transaction.date) < account.balanceFrom) continue;
      const signed = (transaction.transactionType === 'income' ? 1 : -1) * Number(transaction.amount);
      if (Number.isFinite(signed)) moves.set(transaction.date, (moves.get(transaction.date) ?? 0) + signed);
    }
    if (!moves.size) continue;
    const id = `${ACCOUNT_BALANCE_ID_PREFIX}${account.id}`;
    result.positions.push({
      id,
      userId: '',
      name: account.name,
      positionKind: 'asset',
      positionType: 'cash',
      liquidityClass: 'liquid',
      includeInFi: false,
      isEmergencyFund: false,
      restrictionType: 'none',
      currency: 'SGD',
      interestRate: null,
      monthlyPayment: null,
      nextPaymentDate: null,
      originalPrincipal: null,
      linkedAccountId: account.id,
      isArchived: false,
      archivedAt: null,
      latestSnapshot: null,
      createdAt: account.createdAt,
      updatedAt: account.createdAt,
    });
    let running = 0;
    for (const date of [...moves.keys()].sort()) {
      running += moves.get(date)!;
      result.snapshots.push({ id: `${id}:${date}`, userId: '', wealthPositionId: id, valueDate: date, amount: running.toFixed(2), createdAt: account.createdAt, updatedAt: account.createdAt });
    }
  }
  return result;
}

export interface WealthSummary {
  active: WealthPosition[];
  assets: WealthPosition[];
  liabilities: WealthPosition[];
  latest: Map<string, WealthPositionSnapshot>;
  assetTotal: number;
  liabilityTotal: number;
  netWorth: number;
  /** Active positions with no dated value yet. */
  missingValues: number;
}

/** Totals at the latest recorded values on or before `asOf`. */
export function summariseWealth(positions: readonly WealthPosition[], snapshots: readonly WealthPositionSnapshot[], asOf?: string): WealthSummary {
  const latest = latestSnapshotByPosition(snapshots, asOf);
  const active = positions.filter((item) => !item.isArchived);
  const assets = active.filter((item) => item.positionKind === 'asset');
  const liabilities = active.filter((item) => item.positionKind === 'liability');
  const total = (items: WealthPosition[]) => items.reduce((sum, item) => sum + Number(latest.get(item.id)?.amount ?? 0), 0);
  const assetTotal = total(assets);
  const liabilityTotal = total(liabilities);
  return {
    active,
    assets,
    liabilities,
    latest,
    assetTotal,
    liabilityTotal,
    netWorth: assetTotal - liabilityTotal,
    missingValues: active.filter((item) => !latest.has(item.id)).length,
  };
}

/** Plain-language tags for a position row, instead of the raw liquidity class. */
export function wealthPositionTags(position: WealthPosition): string[] {
  const tags = [position.retirementAccount ? 'Retirement account' : wealthTypeLabels[position.positionType]];
  if (position.positionKind === 'liability') {
    if (position.interestRate !== null) tags.push(`${Number((Number(position.interestRate) * 100).toFixed(2))}% a year`);
    return tags;
  }
  if (position.retirementAccount) tags.push(`Available from age ${position.retirementAccount.accessAge}`);
  else if (isLockedPosition(position)) tags.push(position.positionType === 'cpf' ? 'Locked in CPF' : 'Locked until retirement');
  if (position.includeInFi) tags.push('Counts toward FI');
  if (position.isEmergencyFund) tags.push('Emergency fund');
  return tags;
}

export interface DebtPayoffLine {
  text: string;
  warning: boolean;
  /** "2031-03" when a payoff month is projected. */
  payoffMonth: string | null;
}

/**
 * One-line payoff outlook for a liability from its latest balance and saved terms. `formatAmount`
 * writes the interest figure, so callers can use the user's currency and hide amounts when asked.
 */
export function describeDebtPayoff(
  position: WealthPosition,
  balance: number | null,
  asOf: string,
  formatAmount: (value: number) => string = (value) => formatMoney(value, 'SGD', 0),
): DebtPayoffLine {
  if (balance === null) return { text: 'Add a dated balance to see payoff', warning: false, payoffMonth: null };
  if (position.interestRate === null || position.monthlyPayment === null) return { text: 'Add rate and payment to see payoff', warning: false, payoffMonth: null };
  const payoff = calculateDebtPayoff(balance, Number(position.interestRate), Number(position.monthlyPayment), asOf);
  if (payoff.status === 'paid_off') return { text: 'Paid off', warning: false, payoffMonth: null };
  if (payoff.status === 'payment_below_interest') return { text: 'Payment does not cover monthly interest', warning: true, payoffMonth: null };
  if (payoff.status === 'missing_terms') return { text: 'Add rate and payment to see payoff', warning: false, payoffMonth: null };
  const interest = Number(payoff.totalInterest);
  return {
    // Read after "Paid off by <month> · ", so it says what the interest is: the total still to pay on top of the balance.
    text: `${formatAmount(Math.round(interest))} more in interest until then`,
    warning: false,
    payoffMonth: payoff.payoffMonth,
  };
}

/**
 * How much of a loan is repaid: the original amount borrowed minus what is still owed, in cents-safe
 * money, with the share of the original. Null when the original is missing or not above zero.
 * Never negative: a balance above the original (fees, redraws) counts as nothing repaid yet.
 */
export function repaidSoFar(original: number | null | undefined, balance: number | null | undefined): { amount: number; share: number } | null {
  if (original == null || !Number.isFinite(original) || original <= 0 || balance == null || !Number.isFinite(balance)) return null;
  const amount = Math.max(0, Math.round((original - balance) * 100) / 100);
  return { amount, share: Math.min(1, amount / original) };
}

export interface DebtGoalLine {
  text: string;
  /** True when the current payment already clears the debt by the goal month. */
  onTrack: boolean;
  /** Payment needed per month to hit the goal, or null when it cannot be worked out. */
  requiredPayment: number | null;
}

/**
 * The "pay it off by" line for a debt with a goal month: what it takes each month, how that compares
 * with today's payment, or what is missing. Null when there is no goal or nothing is owed.
 */
export function describeDebtGoal(
  position: Pick<WealthPosition, 'interestRate' | 'monthlyPayment' | 'payoffTargetMonth'>,
  balance: number | null,
  asOf: string,
  formatAmount: (value: number) => string = (value) => formatMoney(value, 'SGD', 0),
): DebtGoalLine | null {
  const target = position.payoffTargetMonth;
  if (!target || balance === null || balance <= 0) return null;
  const by = formatShortMonthLabel(target);
  const result = requiredPaymentForTarget(balance, position.interestRate === null ? null : Number(position.interestRate), asOf, target);
  if (result.status === 'paid_off') return null;
  if (result.status === 'missing_rate') return { text: `Add the interest rate to plan paying it off by ${by}.`, onTrack: false, requiredPayment: null };
  if (result.status !== 'ok') {
    const tooFar = target > asOf.slice(0, 7);
    return { text: tooFar ? 'Pick a pay-off month within the next 50 years.' : 'Pick a pay-off month after this one.', onTrack: false, requiredPayment: null };
  }
  const current = position.monthlyPayment === null ? null : Number(position.monthlyPayment);
  if (current !== null && current >= result.monthlyPayment) {
    return { text: `On track to be debt-free by ${by}: your ${formatAmount(current)} a month already does it.`, onTrack: true, requiredPayment: result.monthlyPayment };
  }
  const gap = current === null ? '' : ` (${formatAmount(Math.ceil(result.monthlyPayment - current))} more than now)`;
  return { text: `To be debt-free by ${by}: ${formatAmount(Math.ceil(result.monthlyPayment))} a month${gap}.`, onTrack: false, requiredPayment: result.monthlyPayment };
}

/** Share of the original principal already repaid, or null when the terms are unknown. */
export function debtRepaidShare(position: WealthPosition, balance: number | null): number | null {
  const principal = position.originalPrincipal ? Number(position.originalPrincipal) : null;
  if (!principal || principal <= 0 || balance === null) return null;
  return Math.min(Math.max(1 - balance / principal, 0), 1);
}

/** Sum of the latest values of the chosen assets, or null when any of them has no value yet. */
export function eligibleAssetTotal(positions: readonly WealthPosition[], latest: Map<string, WealthPositionSnapshot>, assetIds: readonly string[]): number | null {
  const chosen = positions.filter((item) => !item.isArchived && item.positionKind === 'asset' && assetIds.includes(item.id));
  if (chosen.length !== assetIds.length || !chosen.every((item) => latest.has(item.id))) return null;
  return chosen.reduce((sum, item) => sum + Number(latest.get(item.id)!.amount), 0);
}

/** Split selected on-device retirement balances from money available to spend today. */
export function retirementAssetBreakdown(positions: readonly WealthPosition[], latest: Map<string, WealthPositionSnapshot>, assetIds: readonly string[], birthMonth: string, asOf: string) {
  const chosen = positions.filter((item) => !item.isArchived && item.positionKind === 'asset' && assetIds.includes(item.id));
  if (chosen.length !== assetIds.length || !chosen.every((item) => latest.has(item.id))) return null;
  if (chosen.some((item) => item.retirementAccount) && !/^\d{4}-(0[1-9]|1[0-2])$/.test(birthMonth)) return null;
  const currentMonth = asOf.slice(0, 7);
  let spendable = 0;
  const deferredAssets: { amount: number; availableMonth: string }[] = [];
  for (const item of chosen) {
    const amount = Number(latest.get(item.id)!.amount);
    if (!Number.isFinite(amount)) return null;
    const accessAge = item.retirementAccount?.accessAge;
    if (accessAge !== undefined && (!Number.isInteger(accessAge) || accessAge < 18 || accessAge > 100)) return null;
    const availableMonth = accessAge === undefined ? null : `${Number(birthMonth.slice(0, 4)) + accessAge}-${birthMonth.slice(5, 7)}`;
    if (availableMonth && availableMonth > currentMonth) deferredAssets.push({ amount, availableMonth });
    else spendable += amount;
  }
  return { spendable, deferredAssets };
}

/** Recorded month-end totals of chosen assets; optional access months keep locked balances out of earlier history. */
export function buildActualPath(positions: readonly WealthPosition[], snapshots: readonly WealthPositionSnapshot[], assetIds: readonly string[], asOf: string, availableMonthById?: ReadonlyMap<string, string>): FirePathPoint[] {
  const chosen = positions.filter((item) => !item.isArchived && item.positionKind === 'asset' && assetIds.includes(item.id));
  if (!chosen.length) return [];
  const currentMonth = asOf.slice(0, 7);
  const months = [...new Set(snapshots.filter((item) => item.valueDate <= asOf).map((item) => item.valueDate.slice(0, 7)))].sort();
  return months.flatMap((month) => {
    const available = chosen.filter((item) => !availableMonthById || !availableMonthById.has(item.id) || availableMonthById.get(item.id)! <= month);
    if (!available.length) return [];
    const values = latestSnapshotByPosition(snapshots, month === currentMonth ? asOf : `${month}-31`);
    if (!available.every((item) => values.has(item.id))) return [];
    const amount = available.reduce((sum, item) => sum + Number(values.get(item.id)!.amount), 0);
    return [{ date: `${month}-01`, amount: amount.toFixed(2), kind: 'actual' as const }];
  });
}

export interface WealthHistoryEntry {
  id: string;
  /** A dated value or contribution, or a position (or credit card) archived or deleted on that date. */
  kind: 'value' | 'contribution' | 'archived' | 'card_archived' | 'card_deleted' | 'account_deleted' | 'account_added' | 'card_added';
  positionId: string;
  date: string;
  amount: string;
}

/**
 * Recent updates, newest first by when each was made (owner, 1 Dec 2026): a value or contribution by
 * when it was saved, an archived or deleted item by when that happened. So an account deleted today
 * sits above a contribution saved earlier with a later date. Ties fall back to the shown date.
 * Archived positions add an entry so a deleted or archived card or account shows (owner, 28 Nov 2026).
 * Each account adds an "added" entry with no amount, its `positionId` being the account id (owner, 1 Dec 2026).
 */
export function recentWealthHistory(snapshots: readonly WealthPositionSnapshot[], contributions: readonly WealthContribution[], limit = 10, positions: readonly WealthPosition[] = [], accounts: readonly Pick<Account, 'id' | 'type' | 'createdAt'>[] = []): WealthHistoryEntry[] {
  const closed = positions
    .filter((item) => item.isArchived && item.archivedAt)
    .map((item) => ({ entry: { id: item.id, kind: item.closedAs ?? 'archived', positionId: item.id, date: getDeviceDateKey(new Date(item.archivedAt!)), amount: '' } as WealthHistoryEntry, at: item.archivedAt! }));
  const rank = (entry: WealthHistoryEntry) => (entry.kind === 'value' || entry.kind === 'contribution' ? 1 : 0);
  const added = accounts.map((item) => ({ entry: { id: item.id, kind: item.type === 'credit_card' ? 'card_added' : 'account_added', positionId: item.id, date: getDeviceDateKey(new Date(item.createdAt)), amount: '' } as WealthHistoryEntry, at: item.createdAt }));
  return [
    ...closed,
    ...added,
    ...snapshots.map((item) => ({ entry: { id: item.id, kind: 'value' as const, positionId: item.wealthPositionId, date: item.valueDate, amount: item.amount }, at: item.createdAt })),
    ...contributions.map((item) => ({ entry: { id: item.id, kind: 'contribution' as const, positionId: item.wealthPositionId, date: item.contributionDate, amount: item.amount }, at: item.createdAt })),
  ]
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '') || b.entry.date.localeCompare(a.entry.date) || rank(a.entry) - rank(b.entry) || b.entry.id.localeCompare(a.entry.id))
    .slice(0, limit)
    .map((item) => item.entry);
}
