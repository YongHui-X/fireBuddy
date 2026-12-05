import { isSqliteReadError, openSqliteFile, type SqlValue } from './sqlite-reader';

/**
 * Reading a Money Manager backup (.mmbak, owner 7 Nov 2026). The backup is the app's SQLite
 * database. It is read on the phone into the same header and rows a CSV gives, so the usual
 * preview, category matching and duplicate checks apply. Layout checked against two real
 * backups (Feb 2023 and Nov 2026):
 * - INOUTCOME holds the records. DO_TYPE 0 is income, 1 expense, 3 and 4 the two sides of a
 *   transfer, 7 a balance adjustment (category -4; 8 is assumed to be its other side). WDATE is
 *   the local date. Any other type is passed on as "Type N" and the preview leaves it out.
 * - ZCATEGORY holds categories; a subcategory points at its main one through pUid.
 * - ASSETS holds accounts (NIC_NAME) and CURRENCY the currency codes.
 * Deleted records (IS_DEL 1) are left out.
 */

export const MONEY_MANAGER_BACKUP_HEADERS = ['Date', 'Type', 'Amount', 'Currency', 'Category', 'Note', 'Account'];

/** A backup that can't be read, with a message to show. Check it with isMoneyManagerBackupError (see SqliteReadError). */
export class MoneyManagerBackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyManagerBackupError';
  }
}

export const isMoneyManagerBackupError = (error: unknown): error is MoneyManagerBackupError =>
  error instanceof Error && error.name === 'MoneyManagerBackupError';

const text = (value: SqlValue | undefined) => (value === null || value === undefined || value instanceof Uint8Array ? '' : String(value).trim());
const isDeleted = (value: SqlValue | undefined) => text(value) === '1';
const pad = (value: number) => String(value).padStart(2, '0');

const typeLabels: Record<string, string> = {
  '0': 'Income',
  '1': 'Expense',
  '3': 'Transfer out',
  '4': 'Transfer in',
  '7': 'Balance adjustment',
  '8': 'Balance adjustment',
};

/** The local date of a record: WDATE when it is a plain date, otherwise ZDATE (milliseconds) on this phone's clock. */
function recordDate(row: Record<string, SqlValue>) {
  const written = text(row.WDATE);
  if (/^\d{4}-\d{2}-\d{2}/.test(written)) return written.slice(0, 10);
  const millis = Number(text(row.ZDATE));
  if (!Number.isFinite(millis) || millis <= 0) return written;
  const date = new Date(millis);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Read Money Manager backup bytes into a header and rows, oldest first. Throws MoneyManagerBackupError when the file isn't one. */
export function readMoneyManagerBackup(bytes: Uint8Array): { headers: string[]; rows: string[][] } {
  let db;
  try {
    db = openSqliteFile(bytes);
  } catch (error) {
    if (isSqliteReadError(error)) throw new MoneyManagerBackupError('This is not a Money Manager backup FireBuddy can read.');
    throw error;
  }
  if (!db.tables.includes('INOUTCOME')) throw new MoneyManagerBackupError('This is not a Money Manager backup FireBuddy can read.');

  const read = (table: string) => {
    try {
      return db.tables.includes(table) ? db.readTable(table) : [];
    } catch (error) {
      if (isSqliteReadError(error)) throw new MoneyManagerBackupError('Part of this backup could not be read. Export to Excel in Money Manager and import that file instead.');
      throw error;
    }
  };

  const categories = new Map(read('ZCATEGORY').map((row) => [text(row.uid), { name: text(row.NAME), parent: text(row.pUid) }]));
  const accounts = new Map(read('ASSETS').map((row) => [text(row.uid), text(row.NIC_NAME)]));
  const currencies = new Map(read('CURRENCY').map((row) => [text(row.uid), text(row.ISO)]));

  const rows = read('INOUTCOME')
    .filter((row) => !isDeleted(row.IS_DEL))
    .map((row) => {
      const doType = text(row.DO_TYPE);
      const category = categories.get(text(row.ctgUid));
      const parent = category && category.parent && category.parent !== '0' ? categories.get(category.parent) : undefined;
      // A subcategory rolls up to its main category; its own name stands in for a missing note.
      const categoryName = parent?.name || category?.name || '';
      const subcategory = parent ? category?.name ?? '' : '';
      const currencyUid = text(row.currencyUid);
      const currency = currencies.get(currencyUid) || /^([A-Z]{3})_/.exec(currencyUid)?.[1] || '';
      const amount = text(row.ZMONEY) || text(row.AMOUNT_ACCOUNT);
      return [
        recordDate(row),
        typeLabels[doType] ?? (doType ? `Type ${doType}` : ''),
        amount,
        currency,
        categoryName,
        text(row.ZCONTENT) || text(row.ZDATA) || subcategory,
        accounts.get(text(row.assetUid)) ?? '',
      ];
    })
    .sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0));

  return { headers: [...MONEY_MANAGER_BACKUP_HEADERS], rows };
}
