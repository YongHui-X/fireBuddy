import { describe, expect, it } from 'vitest';

import { LINKED_VALUE_ID_PREFIX, dedupeSameDaySnapshots, isLinkablePosition, withLinkedBalances, type WealthPosition, type WealthPositionSnapshot } from '../src/index';

type Move = Parameters<typeof withLinkedBalances>[2][number];

/** The previous dates × transactions implementation, kept here as the reference answer. */
function reference(positions: readonly WealthPosition[], snapshots: readonly WealthPositionSnapshot[], transactions: readonly Move[], today: string) {
  const linked = positions.filter((item) => !item.isArchived && item.linkedAccountId && isLinkablePosition(item));
  if (!linked.length) return snapshots;
  const computed: WealthPositionSnapshot[] = [];
  for (const position of linked) {
    const entered = dedupeSameDaySnapshots(snapshots.filter((item) => item.wealthPositionId === position.id)).slice().sort((a, b) => a.valueDate.localeCompare(b.valueDate));
    if (!entered.length) continue;
    const moves = transactions.filter((item) => item.accountId === position.linkedAccountId && item.date <= today && item.date >= entered[0].valueDate);
    for (const date of [...new Set(moves.map((item) => item.date))].sort()) {
      const base = [...entered].reverse().find((item) => item.valueDate <= date)!;
      const savedAt = base.updatedAt ?? base.createdAt ?? '';
      const counted = moves.filter((item) => item.date <= date && (item.date > base.valueDate || (item.date === base.valueDate && (item.createdAt ?? '') > savedAt)));
      if (!counted.length) continue;
      const change = counted.reduce((sum, item) => sum + (item.transactionType === 'income' ? 1 : -1) * (Number(item.amount) || 0), 0);
      const stamp = counted.reduce((latest, item) => ((item.createdAt ?? '') > latest ? item.createdAt! : latest), savedAt);
      computed.push({ ...base, id: `${LINKED_VALUE_ID_PREFIX}${position.id}:${date}`, valueDate: date, amount: (Number(base.amount) + change).toFixed(2), updatedAt: stamp });
    }
  }
  return computed.length ? [...snapshots, ...computed] : snapshots;
}

/** Small deterministic generator so failures reproduce. */
function random(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1103515245 + 12345) % 2147483648;
    return value / 2147483648;
  };
}

const day = (n: number) => `2026-0${1 + Math.floor(n / 28)}-${String(1 + (n % 28)).padStart(2, '0')}`;
const stampAt = (n: number) => `2026-01-01T00:00:${String(n).padStart(2, '0')}.000Z`;

describe('withLinkedBalances', () => {
  it('matches the previous algorithm on random ledgers', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const next = random(seed);
      const position = { id: 'p1', positionKind: 'asset', positionType: 'cash', linkedAccountId: 'a1', isArchived: false } as WealthPosition;
      const snapshots = Array.from({ length: 1 + Math.floor(next() * 4) }, (_, index) => ({
        id: `s${index}`, wealthPositionId: 'p1', valueDate: day(Math.floor(next() * 60)), amount: (next() * 5000).toFixed(2),
        createdAt: stampAt(Math.floor(next() * 60)), updatedAt: stampAt(Math.floor(next() * 60)),
      })) as WealthPositionSnapshot[];
      const transactions: Move[] = Array.from({ length: Math.floor(next() * 40) }, () => ({
        accountId: next() < 0.85 ? 'a1' : 'a2', date: day(Math.floor(next() * 70)), amount: (next() * 300).toFixed(2),
        transactionType: next() < 0.3 ? 'income' : 'expense', createdAt: stampAt(Math.floor(next() * 60)),
      }));
      const today = day(65);
      expect(withLinkedBalances([position], snapshots, transactions, today)).toEqual(reference([position], snapshots, transactions, today));
    }
  });
});
