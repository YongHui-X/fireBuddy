import type { Account, WealthPosition } from '@firebuddy/shared';

/** Give every active Wealth credit card a transaction account without replacing its debt history. */
export function withWealthCardAccounts<T extends { accounts: Account[]; positions: WealthPosition[] }>(records: T, color: string): T {
  const normalName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
  let accounts = records.accounts;
  let changed = false;
  const used = new Set(records.positions
    .filter((position) => !position.isArchived && position.positionKind === 'liability' && position.positionType === 'credit_card')
    .map((position) => position.linkedAccountId)
    .filter((id) => accounts.some((account) => account.id === id && account.type === 'credit_card')));

  const positions = records.positions.map((position) => {
    if (position.isArchived || position.positionKind !== 'liability' || position.positionType !== 'credit_card') return position;
    if (accounts.some((account) => account.id === position.linkedAccountId && account.type === 'credit_card')) return position;

    // Reuse a matching card the person already added in Accounts, provided another debt does not own it.
    let account = accounts.find((item) => item.type === 'credit_card' && !used.has(item.id)
      && normalName(item.name) === normalName(position.name));
    if (!account) {
      const baseName = position.name.trim() || 'Credit card';
      let name = baseName;
      let suffix = 1;
      while (accounts.some((item) => normalName(item.name) === normalName(name))) {
        name = `${baseName} (credit card${suffix === 1 ? '' : ` ${suffix}`})`;
        suffix += 1;
      }
      // A stable ID makes repeated loads and older backup restores safe to run again.
      const baseId = `wealth-card-account:${position.id}`;
      let id = baseId;
      let idSuffix = 1;
      while (accounts.some((item) => item.id === id)) id = `${baseId}:${idSuffix++}`;
      account = {
        id, userId: position.userId, name, type: 'credit_card', color, lastFour: null, isDefault: false,
        createdAt: position.createdAt, updatedAt: position.updatedAt,
      };
      accounts = [...accounts, account];
    }
    used.add(account.id);
    changed = true;
    return { ...position, linkedAccountId: account.id };
  });

  return changed ? { ...records, accounts, positions } : records;
}
