import type { Transaction } from '@firebuddy/shared';

import type { Records } from './fire-buddy-store';
import { STORAGE_KEYS, TRANSACTION_MONTHS_KEY, UNDATED_MONTH, transactionMonthKey } from './storage-keys';

type SavedRecords = Records & { seededOn: string };
/** Every slice kept in a row of its own. The ledger is not here: it is saved one row per month. */
const sliceKeys = {
  currencySettings: STORAGE_KEYS.currencySettings,
  seededOn: STORAGE_KEYS.seededOn,
  categories: STORAGE_KEYS.categories,
  accounts: STORAGE_KEYS.accounts,
  tags: STORAGE_KEYS.tags,
  positions: STORAGE_KEYS.positions,
  snapshots: STORAGE_KEYS.snapshots,
  contributions: STORAGE_KEYS.contributions,
  retirementPlan: STORAGE_KEYS.retirementPlan,
  essentialCategoryIds: STORAGE_KEYS.essentialCategories,
  recurringRules: STORAGE_KEYS.recurringRules,
  cardRepayments: STORAGE_KEYS.cardRepayments,
  accountTransfers: STORAGE_KEYS.accountTransfers,
} satisfies Record<Exclude<keyof SavedRecords, 'transactions'>, string>;

type StoredStrings = Partial<Record<string, string | null | undefined>>;

interface RecordStorage {
  multiSet: (pairs: [string, string][]) => Promise<unknown>;
  multiRemove: (keys: string[]) => Promise<unknown>;
  /** Needed to load, and to find month rows when clearing. */
  multiGet?: (keys: string[]) => Promise<readonly (readonly [string, string | null])[]>;
}

/** What storage holds for one month: the rows, and at launch the exact text they were read from. */
interface StoredMonth {
  rows: readonly Transaction[];
  raw?: string;
}

/** Thrown when saved records exist but cannot be read. The caller must not save anything after it. */
export class RecordLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecordLoadError';
  }
}

function monthOf(transaction: Transaction) {
  const date = (transaction as { date?: unknown } | null)?.date;
  return typeof date === 'string' && /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : UNDATED_MONTH;
}

/** Group the ledger by month, keeping each month's rows in ledger order. */
function groupByMonth(transactions: readonly Transaction[]) {
  const groups = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    const month = monthOf(transaction);
    const rows = groups.get(month);
    if (rows) rows.push(transaction);
    else groups.set(month, [transaction]);
  }
  return groups;
}

/** Edits keep untouched transactions as the same objects, so an unchanged month costs no serialising. */
function sameRows(a: readonly Transaction[], b: readonly Transaction[]) {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) if (a[index] !== b[index]) return false;
  return true;
}

function parseMonthIndex(raw: string | null | undefined): string[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) && parsed.every((item) => typeof item === 'string') ? parsed : null;
  } catch {
    return null;
  }
}

/** Newest month first, so a loaded ledger starts with recent entries. */
function monthIndex(months: Iterable<string>) {
  return JSON.stringify([...months].sort().reverse());
}

/**
 * Loads and saves the records. Saves write only what changed: a changed slice, or the months of
 * the ledger an edit touched. Writes and resets are ordered so the newest edit always wins.
 */
export function createRecordPersistence(storage: RecordStorage) {
  let saved: SavedRecords | undefined;
  // Raw strings read at launch. The first save compares against them, so unchanged slices are not
  // written straight back on every cold start.
  let primed: StoredStrings | undefined;
  /** The ledger as storage holds it, by month. Trusted only while `monthsKnown`. */
  let months = new Map<string, StoredMonth>();
  let monthsKnown = false;
  let savedIndex: string | undefined;
  /** Every month row that may exist in storage, including ones from a write that failed halfway. */
  const everWritten = new Set<string>();
  /** The single ledger row from older builds is still in storage and is removed after the month rows are written. */
  let legacyRow = false;
  let pending = Promise.resolve();

  // A failed operation must not block later edits; only successful writes advance the baseline.
  function enqueue<T>(operation: () => Promise<T>) {
    const result = pending.then(operation);
    pending = result.then(() => undefined, () => undefined);
    return result;
  }

  return {
    /**
     * Read the saved slices and the ledger. `transactions` is null when no ledger was ever saved.
     * Throws `RecordLoadError` when storage cannot be read or holds a ledger that will not parse;
     * the caller must then show a retry and save nothing, so the stored records are left alone.
     */
    load(keys: readonly string[]) {
      return enqueue(async (): Promise<{ stored: StoredStrings; transactions: Transaction[] | null }> => {
        if (!storage.multiGet) throw new RecordLoadError('This storage cannot be read.');
        saved = undefined;
        primed = undefined;
        months = new Map();
        monthsKnown = false;
        savedIndex = undefined;
        legacyRow = false;
        let stored: StoredStrings;
        try {
          stored = Object.fromEntries(await storage.multiGet([...keys, TRANSACTION_MONTHS_KEY])) as StoredStrings;
        } catch {
          throw new RecordLoadError('Saved records could not be read.');
        }
        const legacy = stored[STORAGE_KEYS.transactions];
        const index = parseMonthIndex(stored[TRANSACTION_MONTHS_KEY]);
        let transactions: Transaction[] | null = null;
        if (index) {
          let rows: readonly (readonly [string, string | null])[];
          try {
            rows = await storage.multiGet(index.map(transactionMonthKey));
          } catch {
            throw new RecordLoadError('Saved transactions could not be read.');
          }
          transactions = [];
          const loaded = new Map<string, StoredMonth>();
          index.forEach((month, position) => {
            everWritten.add(month);
            const raw = rows[position]?.[1];
            if (raw == null) return;
            let parsed: unknown;
            try {
              parsed = JSON.parse(raw);
            } catch {
              parsed = null;
            }
            if (!Array.isArray(parsed)) throw new RecordLoadError(`Saved transactions for ${month} could not be read.`);
            loaded.set(month, { rows: parsed as Transaction[], raw });
            for (const row of parsed as Transaction[]) transactions!.push(row);
          });
          months = loaded;
          monthsKnown = true;
          // The stored text itself, so an index that lists a missing month is rewritten on the next save.
          savedIndex = stored[TRANSACTION_MONTHS_KEY] ?? undefined;
        } else if (legacy != null) {
          // An older build's single row: use it now; the first save moves it to month rows.
          let parsed: unknown;
          try {
            parsed = JSON.parse(legacy);
          } catch {
            parsed = null;
          }
          if (!Array.isArray(parsed)) throw new RecordLoadError('Saved transactions could not be read.');
          transactions = parsed as Transaction[];
        }
        legacyRow = legacy != null;
        primed = stored;
        return { stored, transactions };
      });
    },
    save(records: SavedRecords) {
      return enqueue(async () => {
        const pairs: [string, string][] = [];
        for (const key of Object.keys(sliceKeys) as (keyof typeof sliceKeys)[]) {
          if (saved && saved[key] === records[key]) continue;
          const value = key === 'seededOn' ? records.seededOn : JSON.stringify(records[key] ?? null);
          if (!saved && primed && primed[sliceKeys[key]] === value) continue;
          pairs.push([sliceKeys[key], value]);
        }

        let nextMonths = months;
        let nextIndex = savedIndex;
        const dropped: string[] = [];
        const ledgerChanged = !saved || saved.transactions !== records.transactions || !monthsKnown;
        if (ledgerChanged) {
          const groups = groupByMonth(records.transactions ?? []);
          nextMonths = new Map();
          for (const [month, rows] of groups) {
            const before = monthsKnown ? months.get(month) : undefined;
            if (before && sameRows(before.rows, rows)) {
              nextMonths.set(month, before);
              continue;
            }
            const raw = JSON.stringify(rows);
            nextMonths.set(month, { rows });
            // Same content in new objects (a calendar refresh, a restore of identical rows).
            if (before?.raw === raw) continue;
            everWritten.add(month);
            pairs.push([transactionMonthKey(month), raw]);
          }
          for (const month of everWritten) if (!groups.has(month)) dropped.push(month);
          nextIndex = monthIndex(groups.keys());
          if (!monthsKnown || nextIndex !== savedIndex) pairs.push([TRANSACTION_MONTHS_KEY, nextIndex]);
        }
        primed = undefined;
        try {
          if (pairs.length) await storage.multiSet(pairs);
        } catch (error) {
          // A native batch may have partially written; retry every collection on the next edit.
          saved = undefined;
          monthsKnown = false;
          throw error;
        }
        saved = records;
        if (ledgerChanged) {
          // The launch text is only needed for the first comparison; drop it to free memory.
          for (const entry of nextMonths.values()) entry.raw = undefined;
          months = nextMonths;
          monthsKnown = true;
          savedIndex = nextIndex;
          // Only after the new rows are safely written: remove emptied months and the old single row.
          const stale = [...dropped.map(transactionMonthKey), ...(legacyRow ? [STORAGE_KEYS.transactions] : [])];
          if (stale.length) {
            try {
              await storage.multiRemove(stale);
              for (const month of dropped) everWritten.delete(month);
              legacyRow = false;
            } catch {
              // Leftover rows are not listed in the index, so they are never read; removed on a later save.
            }
          }
        }
      });
    },
    /** Clear after pending saves and force the replacement dataset to be written in full. */
    clear(keys: string[]) {
      return enqueue(async () => {
        saved = undefined;
        primed = undefined;
        const monthRows = new Set(everWritten);
        try {
          const index = parseMonthIndex((await storage.multiGet?.([TRANSACTION_MONTHS_KEY]))?.[0]?.[1]);
          for (const month of index ?? []) monthRows.add(month);
        } catch {
          // Fall back to the months this session knows about.
        }
        months = new Map();
        monthsKnown = false;
        savedIndex = undefined;
        await storage.multiRemove([...keys, TRANSACTION_MONTHS_KEY, ...[...monthRows].map(transactionMonthKey)]);
        everWritten.clear();
        legacyRow = false;
      });
    },
  };
}
