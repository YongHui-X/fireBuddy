import { ACCOUNT_BALANCE_ID_PREFIX, summariseWealth, type Account, type WealthPosition, type WealthPositionSnapshot, type WealthPositionType } from '@firebuddy/shared';

export const NET_WORTH_HELP = 'Value of your assets minus outstanding liabilities or debts.';
export const FI_ASSETS_HELP = 'Assets you’ve chosen to count toward financial independence. Some may only be available later.';

export const ESTIMATED_HELP = 'Worked out from your transactions, starting from zero. Tap the account to enter its real balance.';

/** Whether a value was worked out from an account's transactions instead of an entered balance. */
export function isEstimatedBalance(snapshot: { id: string } | undefined) {
  return !!snapshot && snapshot.id.startsWith(ACCOUNT_BALANCE_ID_PREFIX);
}

/** The Cash (wallet) accounts, whose balance is optional in Wealth. */
export function cashWalletIds(accounts: readonly Account[]): ReadonlySet<string> {
  return new Set(accounts.filter((account) => account.type === 'cash').map((account) => account.id));
}

/** Positions less any Cash wallet with no balance by `asOf`, so DouDou's snapshot treats cash as optional too. */
export function withoutBlankCashWallets(positions: readonly WealthPosition[], snapshots: readonly WealthPositionSnapshot[], accounts: readonly Account[], asOf: string): WealthPosition[] {
  const wallets = cashWalletIds(accounts);
  const valued = new Set(snapshots.filter((item) => item.valueDate <= asOf).map((item) => item.wealthPositionId));
  return positions.filter((position) => !(position.linkedAccountId && wallets.has(position.linkedAccountId) && !valued.has(position.id)));
}

/** Keep accounts with no entered balance visible in Wealth without saving records. */
export function unvaluedCashPositions(accounts: readonly Account[], positions: readonly WealthPosition[]): WealthPosition[] {
  const followed = new Set(positions.filter((item) => !item.isArchived).map((item) => item.linkedAccountId));
  return accounts.filter((account) => account.type !== 'credit_card' && account.trackBalance !== false && !followed.has(account.id))
    .map((account) => ({
      id: `account-balance:${account.id}`, userId: account.userId, name: account.name,
      positionKind: 'asset', positionType: 'cash', liquidityClass: 'liquid', restrictionType: 'none',
      includeInFi: false, isEmergencyFund: false, currency: 'SGD', linkedAccountId: account.id,
      interestRate: null, monthlyPayment: null, nextPaymentDate: null, originalPrincipal: null,
      isArchived: false, archivedAt: null, latestSnapshot: null, createdAt: account.createdAt, updatedAt: account.updatedAt,
    }));
}

export type AssetGroup = 'cash' | 'investment' | 'cpf' | 'property' | 'other';
/** The hero breakdown's fixed order; colours follow the group, never its size. */
export const ASSET_GROUPS: readonly AssetGroup[] = ['cash', 'investment', 'cpf', 'property', 'other'];

/**
 * Total assets split by type for the Wealth hero: the latest positive balance of each valued
 * asset, summed per group, in `ASSET_GROUPS` order. Unvalued assets, zeros and negatives are left
 * out, and so are empty groups.
 */
export function assetBreakdown(assets: readonly WealthPosition[], latest: ReadonlyMap<string, { amount: string }>): { group: AssetGroup; amount: number }[] {
  const sums = new Map<AssetGroup, number>();
  for (const position of assets) {
    const amount = Number(latest.get(position.id)?.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const type: WealthPositionType = position.positionType;
    const group: AssetGroup = type === 'cash' || type === 'investment' || type === 'cpf' || type === 'property' ? type : 'other';
    sums.set(group, (sums.get(group) ?? 0) + amount);
  }
  return ASSET_GROUPS.filter((group) => sums.has(group)).map((group) => ({ group, amount: sums.get(group)! }));
}

/**
 * One dated mobile balance sheet: all valued assets less debts, with FI selection kept separate.
 * `cashWalletIds` are the Cash (wallet) accounts: one with no balance is never "missing" and never
 * makes net worth partial, since not everyone keeps cash (owner, 28 Nov 2026). Bank accounts still are.
 */
export function selectMobileWealth(positions: readonly WealthPosition[], snapshots: readonly WealthPositionSnapshot[], asOf: string, cashWalletIds: ReadonlySet<string> = new Set()) {
  const summary = summariseWealth(positions, snapshots.filter((item) => item.amount.trim() !== '' && Number.isFinite(Number(item.amount))), asOf);
  const valuedCount = summary.active.filter((position) => summary.latest.has(position.id)).length;
  const missing = summary.active.filter((position) => !summary.latest.has(position.id) && !(position.linkedAccountId && cashWalletIds.has(position.linkedAccountId)));
  const fiAssets = summary.assets.filter((position) => position.includeInFi);
  return {
    ...summary,
    fiAssets,
    fiAssetTotal: fiAssets.reduce((sum, position) => sum + Number(summary.latest.get(position.id)?.amount ?? 0), 0),
    fiMissingValues: fiAssets.filter((position) => !summary.latest.has(position.id)).length,
    assetBreakdown: assetBreakdown(summary.assets, summary.latest),
    hasValuedPositions: valuedCount > 0,
    /** Active accounts whose value is worked out from transactions, not an entered balance. */
    estimatedValues: summary.active.filter((position) => isEstimatedBalance(summary.latest.get(position.id))).length,
    missingValues: missing.length,
    /** Names of active rows that still need a balance, for "Missing: Gold, DBS". A blank Cash wallet is left out. */
    missingNames: missing.map((position) => position.name),
    completeness: !valuedCount ? 'unavailable' as const : missing.length ? 'partial' as const : 'complete' as const,
    accountsNeedingBalances: summary.active.filter((position) => position.linkedAccountId && !summary.latest.has(position.id)),
  };
}
