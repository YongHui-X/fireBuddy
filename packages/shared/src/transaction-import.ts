import { currencyPrecision } from './currency';
import { getDeviceDateKey } from './format';
import type { Account, Category, CreateTransactionInput, CreateWealthContributionInput, Transaction, TransactionType, WealthContribution } from './types';

/**
 * Importing transactions from another tracker, Excel or FireBuddy's own CSV (PRD 8.2, owner
 * 7 Nov 2026). Everything here is pure: the phone reads the file into rows of text, these helpers
 * guess the columns, read dates and amounts, flag duplicates and build the records to add. The
 * file never leaves the phone.
 */

export const IMPORT_MAX_ROWS = 5000;
export const IMPORT_TEMPLATE_FILENAME = 'firebuddy-import-template.csv';

export type ImportField = 'date' | 'amount' | 'type' | 'category' | 'description' | 'account' | 'currency';
/** Column index per field, or null when the file has no such column. */
export type ImportMapping = Record<ImportField, number | null>;
export type DateOrder = 'dmy' | 'mdy' | 'ymd';
/** Where the type comes from: a column, the amount's sign (minus = expense), or one type for every row. */
export type ImportTypeMode = 'column' | 'signed' | 'expense' | 'income';
/**
 * What to do with money put into investments (owner, 7 Nov 2026): record it in Wealth as
 * contributions to a holding (the default when there is one), leave it out, or add it as spending.
 */
export type ImportInvestmentMode = 'contribution' | 'skip' | 'expense';

export type ImportSkipReason = 'transfer' | 'adjustment' | 'investment' | 'date' | 'amount' | 'zero' | 'future' | 'currency' | 'type';

export const importSkipLabels: Record<ImportSkipReason, string> = {
  transfer: 'Transfers between accounts',
  adjustment: 'Balance adjustments',
  investment: 'Investments (add them in Wealth)',
  date: 'Date not readable',
  amount: 'Amount not readable',
  zero: 'Zero amount',
  future: 'Dated after today',
  currency: 'Different currency',
  type: 'Income or expense not clear',
};

export interface ImportPreviewRow {
  /** Row number in the file, counting the header as row 1, so it matches what a spreadsheet shows. */
  line: number;
  status: 'ready' | 'duplicate' | 'skipped';
  reason?: ImportSkipReason;
  date: string | null;
  transactionType: TransactionType | null;
  /** Positive amount in the account currency. */
  amount: number | null;
  description: string;
  /** Category name as written in the file, trimmed; empty when none. The description falls back to it. */
  categoryName: string;
  accountId: string;
}

/** A category name from the file with no exact match, per type. */
export interface UnknownCategory {
  key: string;
  name: string;
  transactionType: TransactionType;
  count: number;
}

export interface ImportPreview {
  rows: ImportPreviewRow[];
  ready: number;
  duplicates: number;
  skipped: number;
  skippedByReason: Partial<Record<ImportSkipReason, number>>;
  unknownCategories: UnknownCategory[];
  /** Category id for each exactly matched name, keyed like `UnknownCategory.key`. */
  matchedCategories: Record<string, string>;
  /**
   * Rows set as one type whose category exists in FireBuddy only as the other type (Food set as
   * income): usually a sign the income or expense choice is wrong for this file.
   */
  typeMismatch: { rows: number; names: string[]; transactionType: TransactionType } | null;
  /** Rows of money put into investments, whatever the investment choice: how many and their total. */
  investments: { rows: number; total: number };
}

export interface ImportPreviewOptions {
  dateOrder: DateOrder;
  typeMode: ImportTypeMode;
  batchAccountId: string;
  accounts: readonly Pick<Account, 'id' | 'name'>[];
  categories: readonly Pick<Category, 'id' | 'name' | 'categoryType'>[];
  existing: readonly Pick<Transaction, 'date' | 'amount' | 'transactionType' | 'description'>[];
  accountCurrency?: string;
  today?: string;
  /** 'expense' imports investment rows as spending; otherwise they are held back with the reason 'investment'. */
  investments?: ImportInvestmentMode;
}

/** Read CSV text into rows: quotes, doubled quotes, CRLF and a BOM; `,`, `;` or tab, whichever the header uses most. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, '');
  const firstLine = source.slice(0, source.search(/\r?\n/) === -1 ? source.length : source.search(/\r?\n/));
  const count = (char: string) => firstLine.split(char).length - 1;
  const delimiter = [',', ';', '\t'].reduce((best, char) => (count(char) > count(best) ? char : best), ',');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') { cell += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === delimiter) { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return dropBlankRows(rows);
}

/** Rows whose cells are all empty are left out, wherever they come from (CSV or a spreadsheet). */
export function dropBlankRows(rows: readonly (readonly unknown[])[]): string[][] {
  return rows
    .map((row) => row.map((value) => (value === null || value === undefined ? '' : String(value))))
    .filter((row) => row.some((value) => value.trim() !== ''));
}

const synonyms: Record<ImportField, string[]> = {
  date: ['date', 'period', 'transaction date', 'time', 'day', 'datetime', 'date time'],
  amount: ['amount', 'amount (sgd)', 'value', 'sgd', 'amt', 'sum', 'price'],
  type: ['type', 'income/expense', 'income / expense', 'transaction type', 'in/out', 'kind'],
  category: ['category', 'main category', 'category name'],
  description: ['note', 'notes', 'description', 'memo', 'remarks', 'details', 'item', 'merchant', 'payee', 'title', 'name'],
  account: ['account', 'accounts', 'account name', 'wallet', 'payment method'],
  currency: ['currency', 'ccy'],
};

const normaliseHeader = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

/** Guess which column holds each field from the header names; the person can change any of them. */
export function guessColumnMapping(headers: readonly string[]): ImportMapping {
  const names = headers.map(normaliseHeader);
  const taken = new Set<number>();
  const mapping = {} as ImportMapping;
  // Exact names first, then names that start with a synonym (e.g. "Amount (USD)", "Date posted").
  for (const field of Object.keys(synonyms) as ImportField[]) {
    // Synonyms are in order of preference, so "Amount" beats a base currency column such as "SGD".
    let found = -1;
    for (const word of synonyms[field]) {
      found = names.findIndex((name, index) => !taken.has(index) && name === word);
      if (found !== -1) break;
    }
    if (found === -1) found = names.findIndex((name, index) => !taken.has(index) && synonyms[field].some((word) => name.startsWith(`${word} `) || name.startsWith(`${word}(`)));
    mapping[field] = found === -1 ? null : found;
    if (found !== -1) taken.add(found);
  }
  // FireBuddy's own export carries IDs next to names; never pick those.
  for (const field of ['category', 'account'] as const) {
    const index = mapping[field];
    if (index !== null && /\bid\b/.test(names[index])) mapping[field] = null;
  }
  return mapping;
}

/** Guess the type mode: a type column if one was found, otherwise the amount's sign when the file has negatives. */
export function guessTypeMode(rows: readonly (readonly string[])[], mapping: ImportMapping): ImportTypeMode {
  if (mapping.type !== null) return 'column';
  const amountIndex = mapping.amount;
  if (hasNegativeAmounts(rows, amountIndex)) return 'signed';
  return 'expense';
}

const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function validDate(year: number, month: number, day: number) {
  if (year < 100) year += 2000;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1) return null;
  if (day > new Date(year, month, 0).getDate()) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Read one date cell as YYYY-MM-DD, or null. A time after the date is ignored. */
export function parseImportDate(value: string, order: DateOrder): string | null {
  const text = value.trim().replace(/^'/, '');
  if (!text) return null;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[ T])/.exec(text);
  if (iso) return validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const named = /^(\d{1,2})[\s-]+([a-z]{3})[a-z]*\.?[\s-,]+(\d{2,4})\b/i.exec(text) ?? null;
  if (named) {
    const month = monthNames.indexOf(named[2].toLowerCase()) + 1;
    return month ? validDate(Number(named[3]), month, Number(named[1])) : null;
  }
  const namedFirst = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{2,4})\b/i.exec(text);
  if (namedFirst) {
    const month = monthNames.indexOf(namedFirst[1].toLowerCase()) + 1;
    return month ? validDate(Number(namedFirst[3]), month, Number(namedFirst[2])) : null;
  }
  const parts = /^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?:$|[ T,])/.exec(text);
  if (!parts) return null;
  const [a, b, c] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (parts[1].length === 4) return validDate(a, b, c);
  if (order === 'mdy') return validDate(c, a, b);
  if (order === 'ymd') return validDate(a, b, c);
  return validDate(c, b, a);
}

/**
 * Pick the date order the file must use: a first number above 12 means day first, a second above
 * 12 means month first. When nothing settles it, day first, as in Singapore.
 */
export function detectDateOrder(values: readonly string[]): DateOrder {
  let dayFirst = false;
  let monthFirst = false;
  let yearFirst = false;
  for (const value of values) {
    const parts = /^\s*'?(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})/.exec(value);
    if (!parts) continue;
    if (parts[1].length === 4) { yearFirst = true; continue; }
    if (Number(parts[1]) > 12) dayFirst = true;
    if (Number(parts[2]) > 12) monthFirst = true;
  }
  if (monthFirst && !dayFirst) return 'mdy';
  if (yearFirst && !dayFirst && !monthFirst) return 'ymd';
  return 'dmy';
}

/** Read an amount cell: currency signs, thousands commas, spaces and (brackets) for negatives. */
export function parseImportAmount(value: string): number | null {
  let text = value.trim().replace(/^'/, '');
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) { negative = true; text = text.slice(1, -1); }
  text = text.replace(/[A-Za-z$€£¥₹\s ]/g, '');
  if (text.startsWith('-')) { negative = !negative; text = text.slice(1); }
  else if (text.startsWith('+')) text = text.slice(1);
  if (text.endsWith('-')) { negative = !negative; text = text.slice(0, -1); }
  text = text.replace(/,(?=\d{3}(\D|$))/g, '');
  if (/^\d+,\d{1,2}$/.test(text)) text = text.replace(',', '.');
  if (!/^\d*\.?\d+$/.test(text)) return null;
  const amount = Number(text);
  return Number.isFinite(amount) ? (negative ? -amount : amount) : null;
}

/** A balance set by hand in another app (Money Manager's "Modified Bal."): not real income or spending. */
const adjustmentPattern = /modif(ied|y)?\.?\s*bal|balance\s*(adj|mod)|^adjust|opening\s*bal/i;

/**
 * Money put into investments, which other apps log as spending. FireBuddy keeps investments in
 * Wealth, not in spending, so these rows are left out (owner, 7 Nov 2026). Investment income
 * such as dividends is still imported.
 */
const investmentPattern = /^(investments?|investing|invest)$/i;

/**
 * Read a type cell. Transfers and balance adjustments come back as such so they can be skipped:
 * a transfer isn't income or spending, and an adjustment only resets a balance.
 */
export function parseImportType(value: string): TransactionType | 'transfer' | 'adjustment' | null {
  const text = value.trim().toLowerCase().replace(/^'/, '');
  if (/transfer|^trf/.test(text)) return 'transfer';
  if (adjustmentPattern.test(text)) return 'adjustment';
  if (/^(income|inc\.?|in|credit|cr|earning|earnings|revenue|salary|\+)$/.test(text)) return 'income';
  if (/^(expense|expenses|exp\.?|out|debit|dr|spending|spend|-)$/.test(text)) return 'expense';
  return null;
}

/** Drop the apostrophe FireBuddy's export puts before =, +, -, @ so spreadsheets don't run it. */
function cleanText(value: string | undefined) {
  const text = (value ?? '').trim();
  return /^'[=+\-@\t\r]/.test(text) ? text.slice(1) : text;
}

/**
 * Emoji, skin tones, arrows and other symbols other apps put in category names ("🍜 Food").
 * Written as ranges, not \p{...} classes, so the phone's JavaScript engine is sure to accept it.
 */
const decoration = /[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{E0000}-\u{E007F}︎️‍⃣]/gu;

/** A category name without its emoji ("🍜 Food" becomes "Food"), or as written when it is only emoji. */
export const plainCategoryName = (name: string) => name.replace(decoration, ' ').replace(/\s+/g, ' ').trim() || name.trim();

/** Category match key: type plus the name without emoji, case or extra spaces, so "🍜 Food" matches Food. */
const categoryKey = (type: TransactionType, name: string) => {
  return `${type}:${plainCategoryName(name).toLowerCase()}`;
};
const duplicateKey = (date: string, type: TransactionType, amount: number, description: string) =>
  `${date}|${type}|${amount.toFixed(2)}|${description.trim().toLowerCase()}`;

/** Read every data row (header excluded) into a preview: what will be added, what looks already recorded, and what is skipped and why. */
export function buildImportPreview(rows: readonly (readonly string[])[], mapping: ImportMapping, options: ImportPreviewOptions): ImportPreview {
  const today = options.today ?? getDeviceDateKey();
  const cell = (row: readonly string[], field: ImportField) => {
    const index = mapping[field];
    return index === null ? '' : row[index] ?? '';
  };
  const accountsByName = new Map(options.accounts.map((account) => [account.name.trim().toLowerCase(), account.id]));
  const categoriesByKey = new Map(options.categories.map((category) => [categoryKey(category.categoryType, category.name), category.id]));
  const existing = new Set(options.existing.map((item) => duplicateKey(item.date, item.transactionType, Math.abs(Number(item.amount)) || 0, item.description)));
  const accountCurrency = options.accountCurrency?.toUpperCase();

  const previewRows: ImportPreviewRow[] = [];
  const unknown = new Map<string, UnknownCategory>();
  const matchedCategories: Record<string, string> = {};
  const skippedByReason: Partial<Record<ImportSkipReason, number>> = {};
  const mismatched = new Map<TransactionType, { rows: number; names: Set<string> }>();
  const investments = { rows: 0, total: 0 };

  rows.forEach((row, index) => {
    const categoryName = cleanText(cell(row, 'category'));
    // A row with no note takes its category name, as Money Manager often leaves notes blank.
    const description = cleanText(cell(row, 'description')) || plainCategoryName(categoryName);
    const accountName = cleanText(cell(row, 'account')).toLowerCase();
    const base = { line: index + 2, description, categoryName, accountId: accountsByName.get(accountName) ?? options.batchAccountId };
    const skip = (reason: ImportSkipReason, extra: Partial<ImportPreviewRow> = {}) => {
      skippedByReason[reason] = (skippedByReason[reason] ?? 0) + 1;
      previewRows.push({ ...base, date: null, transactionType: null, amount: null, ...extra, status: 'skipped', reason });
    };

    const date = parseImportDate(cell(row, 'date'), options.dateOrder);
    const signed = parseImportAmount(cell(row, 'amount'));
    if (adjustmentPattern.test(categoryName)) return skip('adjustment', { date });
    let type: TransactionType | null = null;
    if (options.typeMode === 'column') {
      const parsed = parseImportType(cell(row, 'type'));
      if (parsed === 'transfer') return skip('transfer', { date });
      if (parsed === 'adjustment') return skip('adjustment', { date });
      type = parsed;
    } else if (options.typeMode === 'signed') type = signed === null ? null : signed < 0 ? 'expense' : 'income';
    else type = options.typeMode;

    if (!date) return skip('date');
    if (signed === null) return skip('amount', { date });
    const currency = cleanText(cell(row, 'currency')).toUpperCase();
    if (currency && accountCurrency && /^[A-Z]{3}$/.test(currency) && currency !== accountCurrency) return skip('currency', { date });
    if (!type) return skip('type', { date });
    const amount = Number(Math.abs(signed).toFixed(currencyPrecision(accountCurrency ?? 'SGD')));
    if (amount === 0) return skip('zero', { date, transactionType: type });
    if (date > today) return skip('future', { date, transactionType: type, amount });

    if (type === 'expense' && investmentPattern.test(plainCategoryName(categoryName))) {
      investments.rows += 1;
      investments.total += amount;
      if (options.investments !== 'expense') return skip('investment', { date, transactionType: type, amount });
    }
    if (categoryName) {
      const key = categoryKey(type, categoryName);
      const match = categoriesByKey.get(key);
      if (match) matchedCategories[key] = match;
      else {
        const otherType: TransactionType = type === 'income' ? 'expense' : 'income';
        if (categoriesByKey.has(categoryKey(otherType, categoryName))) {
          const entry = mismatched.get(type) ?? { rows: 0, names: new Set<string>() };
          entry.rows += 1;
          entry.names.add(plainCategoryName(categoryName));
          mismatched.set(type, entry);
        }
        const entry = unknown.get(key) ?? { key, name: categoryName, transactionType: type, count: 0 };
        entry.count += 1;
        unknown.set(key, entry);
      }
    }
    const duplicate = existing.has(duplicateKey(date, type, amount, description));
    previewRows.push({ ...base, status: duplicate ? 'duplicate' : 'ready', date, transactionType: type, amount });
  });

  return {
    rows: previewRows,
    ready: previewRows.filter((row) => row.status === 'ready').length,
    duplicates: previewRows.filter((row) => row.status === 'duplicate').length,
    skipped: previewRows.filter((row) => row.status === 'skipped').length,
    skippedByReason,
    unknownCategories: [...unknown.values()].sort((left, right) => right.count - left.count || left.name.localeCompare(right.name)),
    matchedCategories,
    typeMismatch: [...mismatched.entries()]
      .sort((left, right) => right[1].rows - left[1].rows)
      .map(([transactionType, entry]) => ({ rows: entry.rows, names: [...entry.names], transactionType }))[0] ?? null,
    investments,
  };
}

/**
 * The held back investment rows as Wealth contributions to one holding, oldest first. A row
 * matching a contribution already recorded for that holding (same date and amount) is not added again.
 */
export function toImportContributions(
  preview: ImportPreview,
  wealthPositionId: string,
  existing: readonly Pick<WealthContribution, 'wealthPositionId' | 'contributionDate' | 'amount'>[] = [],
): CreateWealthContributionInput[] {
  const key = (date: string, amount: number) => `${date}|${amount.toFixed(2)}`;
  const seen = new Set(existing.filter((item) => item.wealthPositionId === wealthPositionId).map((item) => key(item.contributionDate, Math.abs(Number(item.amount)) || 0)));
  const contributions: CreateWealthContributionInput[] = [];
  for (const row of preview.rows) {
    if (row.reason !== 'investment' || !row.date || row.amount === null) continue;
    if (seen.has(key(row.date, row.amount))) continue;
    const note = row.description && row.description.toLowerCase() !== plainCategoryName(row.categoryName).toLowerCase() ? row.description : null;
    contributions.push({ wealthPositionId, contributionDate: row.date, amount: row.amount.toFixed(2), note });
  }
  return contributions.sort((left, right) => (left.contributionDate < right.contributionDate ? -1 : left.contributionDate > right.contributionDate ? 1 : 0));
}

/** Whether any amount in the amount column is below zero, so "minus means expense" can apply to this file. */
export function hasNegativeAmounts(rows: readonly (readonly string[])[], amountIndex: number | null) {
  return amountIndex !== null && rows.some((row) => (parseImportAmount(row[amountIndex] ?? '') ?? 0) < 0);
}

/** The rows to add. `categoryChoices` maps an unknown category's key to an existing category id, or null for Uncategorised. */
export function toImportInputs(
  preview: ImportPreview,
  categoryChoices: Readonly<Record<string, string | null>>,
  includeDuplicates: boolean,
  accountCurrency = 'SGD',
): CreateTransactionInput[] {
  const precision = currencyPrecision(accountCurrency);
  return preview.rows
    .filter((row) => row.status === 'ready' || (includeDuplicates && row.status === 'duplicate'))
    .map((row) => {
      const type = row.transactionType!;
      const key = row.categoryName ? categoryKey(type, row.categoryName) : '';
      return {
        date: row.date!,
        transactionType: type,
        amount: row.amount!.toFixed(precision),
        description: row.description,
        categoryId: key ? preview.matchedCategories[key] ?? categoryChoices[key] ?? null : null,
        accountId: row.accountId,
        tagIds: [],
      };
    });
}

/** Totals of the rows that would be added, per account, for the review step. */
export function summariseImport(inputs: readonly CreateTransactionInput[]) {
  let income = 0;
  let expenses = 0;
  let first: string | null = null;
  let last: string | null = null;
  const byAccount = new Map<string, { income: number; expenses: number; count: number }>();
  for (const input of inputs) {
    const amount = Number(input.amount);
    const entry = byAccount.get(input.accountId) ?? { income: 0, expenses: 0, count: 0 };
    if (input.transactionType === 'income') { income += amount; entry.income += amount; }
    else { expenses += amount; entry.expenses += amount; }
    entry.count += 1;
    byAccount.set(input.accountId, entry);
    if (!first || input.date < first) first = input.date;
    if (!last || input.date > last) last = input.date;
  }
  return { income, expenses, first, last, byAccount };
}

/** The template people copy their old records into: the minimum columns plus two filled examples. */
export function buildImportTemplateCsv() {
  return '﻿' + [
    'Date,Type,Amount,Category,Description,Account',
    '01/11/2026,Expense,12.50,Food,Chicken rice and kopi,',
    '25/11/2026,Income,4500.00,Salary,November pay,',
  ].join('\r\n') + '\r\n';
}
