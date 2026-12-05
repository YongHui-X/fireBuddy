import { guessColumnMapping, IMPORT_MAX_ROWS, parseImportAmount } from './transaction-import';

/**
 * Opening one sheet of a file to import (PRD 8.2, owner 8 Nov 2026). A sheet is either rows of
 * transactions (the usual layout) or a planner's **monthly totals**: category names down the
 * side and months across the top. Monthly totals are turned into rows of transactions here, one
 * per filled cell dated the last day of its month, so the usual preview, category matching and
 * duplicate checks apply unchanged.
 */

export interface ImportSheet {
  name: string;
  /** Every non blank row, the first being the column names for the rows layout. */
  rows: string[][];
}

export type ImportSheetLayout = 'rows' | 'monthly';

export interface PreparedImportSheet {
  headers: string[];
  rows: string[][];
  layout: ImportSheetLayout;
  /** Monthly totals only: false when the sheet names no year, so the fallback year was used and the person should pick one. */
  yearFound: boolean;
  /** Whether FireBuddy found what it needs: Date and Amount columns, or monthly totals. */
  recognised: boolean;
}

export const MONTHLY_TOTALS_HEADERS = ['Date', 'Type', 'Amount', 'Category', 'Note'];

const fullMonths = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** A month heading: "JAN", "January", "Sept", "Jan 2024", "Jan-24", or a date cell read as 2024-01-01. */
function readMonthHeading(cell: string | undefined): { month: number; year: number | null } | null {
  const text = (cell ?? '').trim().toLowerCase();
  if (!text) return null;
  const iso = /^(\d{4})-(\d{2})-\d{2}$/.exec(text);
  if (iso) {
    const month = Number(iso[2]);
    return month >= 1 && month <= 12 ? { month, year: Number(iso[1]) } : null;
  }
  const match = /^([a-z]{3,9})\.?(?:[\s\-'/,]*(\d{4}|\d{2}))?$/.exec(text);
  if (!match) return null;
  const index = fullMonths.findIndex((name) => name.startsWith(match[1]));
  if (index === -1) return null;
  const year = match[2] ? (match[2].length === 2 ? 2000 + Number(match[2]) : Number(match[2])) : null;
  return { month: index + 1, year };
}

type Section = 'income' | 'expense' | 'investment';

/** What a section heading says the rows below it are; null when it doesn't say. Income is checked first, so "Investment income" is income. */
function sectionOf(label: string): Section | null {
  if (/income|earning|revenue|salary|money in/i.test(label)) return 'income';
  if (/invest/i.test(label)) return 'investment';
  if (/expense|spend|essential|bill|needs|wants|fixed|variable|recurr|reccur|other|one.?off|lifestyle|living|cost|outgoing|money out/i.test(label)) return 'expense';
  return null;
}

/** Rows that sum up others rather than record money: totals, averages, savings and rates. */
const summaryPattern = /\b(total|subtotal|sum|net|balance|average|avg|surplus|deficit|cash ?flow|remaining|left ?over)\b|savings? (rate|per month)|\brate\b|%/i;

const isYear = (value: string) => /^(19|20)\d{2}$/.test(value);
const pad = (value: number) => String(value).padStart(2, '0');
const lastDayOfMonth = (year: number, month: number) => `${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}`;

/**
 * Read a monthly totals sheet into rows with the columns Date, Type, Amount, Category and Note.
 * A row with three or more month headings starts a block; a year above it (2024) or in the
 * headings (Jan 2024) dates it, else `fallbackYear`. Headings with no amounts set the type of the
 * rows below; when a block has headings, rows above the first are a summary and left out.
 * Returns null when no month headings are found.
 */
export function readMonthlyTotals(rows: readonly (readonly string[])[], fallbackYear: number): { headers: string[]; rows: string[][]; yearFound: boolean } | null {
  type Entry = { section: Section | null; label: string; month: number; year: number | null; amount: number };
  const entries: Entry[] = [];
  let columns: { index: number; month: number; year: number | null }[] = [];
  let labelEnd = 0;
  let blockYear: number | null = null;
  let section: Section | null = null;
  let pending: Entry[] = [];
  let blockHasHeading = false;
  let foundHeadings = false;

  const flush = () => {
    for (const entry of pending) {
      if (entry.section === null && blockHasHeading) continue;
      entries.push({ ...entry, section: entry.section ?? 'expense' });
    }
    pending = [];
    blockHasHeading = false;
    section = null;
  };

  for (const row of rows) {
    const headings = row.flatMap((cell, index) => {
      const heading = readMonthHeading(cell);
      return heading ? [{ index, ...heading }] : [];
    });
    if (new Set(headings.map((heading) => heading.month)).size >= 3) {
      flush();
      columns = headings;
      labelEnd = headings[0].index;
      foundHeadings = true;
      const yearCell = row.slice(0, labelEnd).map((cell) => (cell ?? '').trim()).find(isYear);
      if (yearCell) blockYear = Number(yearCell);
      continue;
    }
    if (!columns.length || labelEnd === 0) continue;
    const label = row.slice(0, labelEnd).map((cell) => (cell ?? '').trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ');
    if (!label) continue;
    const amounts = columns.map((column) => ({ column, amount: parseImportAmount(row[column.index] ?? '') }));
    if (isYear(label) && !amounts.some((item) => item.amount)) {
      flush();
      blockYear = Number(label);
      continue;
    }
    if (!amounts.some((item) => item.amount !== null)) {
      const kind = sectionOf(label);
      if (kind) { section = kind; blockHasHeading = true; }
      continue;
    }
    if (summaryPattern.test(label)) continue;
    for (const { column, amount } of amounts) {
      if (!amount) continue;
      pending.push({ section, label, month: column.month, year: column.year ?? blockYear, amount: Math.abs(amount) });
    }
  }
  flush();
  if (!foundHeadings) return null;

  const out = entries.map((entry, order) => {
    const date = lastDayOfMonth(entry.year ?? fallbackYear, entry.month);
    const amount = String(Math.round(entry.amount * 100) / 100);
    const note = `${entry.label}, monthly total`;
    const row = entry.section === 'investment'
      ? [date, 'Expense', amount, 'Investments', note]
      : [date, entry.section === 'income' ? 'Income' : 'Expense', amount, entry.label, note];
    return { row, order };
  });
  out.sort((left, right) => (left.row[0] < right.row[0] ? -1 : left.row[0] > right.row[0] ? 1 : left.order - right.order));
  return { headers: [...MONTHLY_TOTALS_HEADERS], rows: out.map((item) => item.row), yearFound: entries.every((entry) => entry.year !== null) };
}

/**
 * Open a sheet for the import: its rows as they are when the first row has Date and Amount
 * columns, otherwise its monthly totals when it has them, otherwise its rows for the person to
 * match by hand. Returns an error to show when there is nothing to import or too much.
 */
export function prepareImportSheet(rows: readonly (readonly string[])[], fallbackYear: number): PreparedImportSheet | { error: string } {
  const tooMany = (count: number) => ({ error: `That sheet has ${count.toLocaleString('en-SG')} rows. Import up to ${IMPORT_MAX_ROWS.toLocaleString('en-SG')} at a time.` });
  const guess = rows.length ? guessColumnMapping(rows[0]) : null;
  const hasColumns = Boolean(guess && guess.date !== null && guess.amount !== null);
  if (!hasColumns) {
    const monthly = readMonthlyTotals(rows, fallbackYear);
    if (monthly && monthly.rows.length) {
      if (monthly.rows.length > IMPORT_MAX_ROWS) return tooMany(monthly.rows.length);
      return { ...monthly, layout: 'monthly', recognised: true };
    }
    // Month headings with nothing under them: a planner not filled in yet.
    if (monthly) return { error: 'This sheet has months but no amounts yet. Fill in some months, then import it.' };
  }
  if (rows.length < 2) return { error: 'No rows found. The first row should be the column names, with a transaction on each row below.' };
  if (rows.length - 1 > IMPORT_MAX_ROWS) return tooMany(rows.length - 1);
  const [headers, ...body] = rows;
  return {
    headers: headers.map((header, index) => header.trim() || `Column ${index + 1}`),
    rows: body.map((row) => [...row]),
    layout: 'rows',
    yearFound: true,
    recognised: hasColumns,
  };
}
