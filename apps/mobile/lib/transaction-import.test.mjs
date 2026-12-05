import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildImportPreview,
  buildImportTemplateCsv,
  buildTransactionCsv,
  detectDateOrder,
  guessColumnMapping,
  guessTypeMode,
  hasNegativeAmounts,
  MoneyManagerBackupError,
  openSqliteFile,
  parseCsv,
  prepareImportSheet,
  readMonthlyTotals,
  parseImportAmount,
  parseImportDate,
  parseImportType,
  readMoneyManagerBackup,
  toImportContributions,
  toImportInputs,
} from '@firebuddy/shared';

const accounts = [{ id: 'acc-cash', name: 'Cash' }, { id: 'acc-dbs', name: 'DBS Multiplier' }];
const categories = [
  { id: 'cat-food', name: 'Food', categoryType: 'expense' },
  { id: 'cat-transport', name: 'Transport', categoryType: 'expense' },
  { id: 'cat-salary', name: 'Salary', categoryType: 'income' },
];
const base = { batchAccountId: 'acc-cash', accounts, categories, existing: [], accountCurrency: 'SGD', today: '2026-11-07' };

function preview(text, overrides = {}) {
  const [headers, ...rows] = parseCsv(text);
  const mapping = guessColumnMapping(headers);
  const dates = mapping.date === null ? [] : rows.map((row) => row[mapping.date]);
  return {
    mapping,
    result: buildImportPreview(rows, mapping, { dateOrder: detectDateOrder(dates), typeMode: guessTypeMode(rows, mapping), ...base, ...overrides }),
  };
}

describe('parseCsv', () => {
  it('reads quotes, doubled quotes, CRLF and a BOM', () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
  });
  it('detects a semicolon or tab delimiter from the header', () => {
    expect(parseCsv('Date;Amount\n1/1/2026;5,50')).toEqual([['Date', 'Amount'], ['1/1/2026', '5,50']]);
    expect(parseCsv('Date\tAmount\n1/1/2026\t5')).toEqual([['Date', 'Amount'], ['1/1/2026', '5']]);
  });
  it('keeps line breaks inside quoted notes', () => {
    expect(parseCsv('Note,Amount\n"two\nlines",3')).toEqual([['Note', 'Amount'], ['two\nlines', '3']]);
  });
});

describe('guessColumnMapping', () => {
  it('maps a Money Manager style export', () => {
    const mapping = guessColumnMapping(['Period', 'Accounts', 'Category', 'Subcategory', 'Note', 'SGD', 'Income/Expense', 'Description', 'Amount', 'Currency']);
    expect(mapping).toMatchObject({ date: 0, account: 1, category: 2, description: 4, type: 6, amount: 8, currency: 9 });
  });
  it('maps FireBuddy’s own export and never picks the ID columns', () => {
    const headers = ['Transaction ID', 'Date', 'Type', 'Description', 'Amount (SGD)', 'Category', 'Category ID', 'Account', 'Account ID', 'Tags', 'Tag IDs', 'Created At', 'Updated At'];
    expect(guessColumnMapping(headers)).toMatchObject({ date: 1, type: 2, description: 3, amount: 4, category: 5, account: 7 });
  });
});

describe('dates and amounts', () => {
  it('reads day first, month first and year first dates', () => {
    expect(parseImportDate('07/11/2026', 'dmy')).toBe('2026-11-07');
    expect(parseImportDate('11/07/2026', 'mdy')).toBe('2026-11-07');
    expect(parseImportDate('2026-11-07 14:30', 'dmy')).toBe('2026-11-07');
    expect(parseImportDate('7 Nov 2026', 'dmy')).toBe('2026-11-07');
    expect(parseImportDate('Nov 7, 2026', 'dmy')).toBe('2026-11-07');
    expect(parseImportDate('7-11-26', 'dmy')).toBe('2026-11-07');
    expect(parseImportDate('31/02/2026', 'dmy')).toBeNull();
    expect(parseImportDate('soon', 'dmy')).toBeNull();
  });
  it('settles the date order from the file, defaulting to day first', () => {
    expect(detectDateOrder(['13/01/2026', '02/03/2026'])).toBe('dmy');
    expect(detectDateOrder(['01/13/2026', '02/03/2026'])).toBe('mdy');
    expect(detectDateOrder(['02/03/2026'])).toBe('dmy');
    expect(detectDateOrder(['2026-02-03'])).toBe('ymd');
  });
  it('reads signs, brackets, currency symbols and thousands commas', () => {
    expect(parseImportAmount('S$1,234.50')).toBe(1234.5);
    expect(parseImportAmount('-12.30')).toBe(-12.3);
    expect(parseImportAmount('(12.30)')).toBe(-12.3);
    expect(parseImportAmount('SGD 8')).toBe(8);
    expect(parseImportAmount('5,50')).toBe(5.5);
    expect(parseImportAmount('abc')).toBeNull();
  });
});

describe('buildImportPreview', () => {
  const moneyManager = [
    'Period,Accounts,Category,Note,Amount,Income/Expense,Currency',
    '05/11/2026,Cash,Food,Chicken rice,4.50,Exp.,SGD',
    '05/11/2026,DBS Multiplier,Bubble tea,,3.80,Exp.,SGD',
    '01/11/2026,DBS Multiplier,Salary,November pay,"4,500.00",Income,SGD',
    '02/11/2026,DBS Multiplier,,To savings,500,Transfer-Out,SGD',
    '03/11/2026,Cash,Food,Tokyo ramen,1200,Exp.,JPY',
    '04/11/2026,Cash,Food,Free sample,0,Exp.,SGD',
    '20/11/2026,Cash,Food,Later,5,Exp.,SGD',
    'someday,Cash,Food,Bad date,5,Exp.,SGD',
  ].join('\n');

  it('sorts rows into ready and skipped, with reasons', () => {
    const { result } = preview(moneyManager);
    expect(result.ready).toBe(3);
    expect(result.skippedByReason).toEqual({ transfer: 1, currency: 1, zero: 1, future: 1, date: 1 });
    const ready = result.rows.filter((row) => row.status === 'ready');
    expect(ready.map((row) => [row.line, row.date, row.transactionType, row.amount, row.accountId])).toEqual([
      [2, '2026-11-05', 'expense', 4.5, 'acc-cash'],
      [3, '2026-11-05', 'expense', 3.8, 'acc-dbs'],
      [4, '2026-11-01', 'income', 4500, 'acc-dbs'],
    ]);
  });

  it('matches category names exactly and lists the rest for the person to map', () => {
    const { result } = preview(moneyManager);
    expect(result.unknownCategories).toEqual([{ key: 'expense:bubble tea', name: 'Bubble tea', transactionType: 'expense', count: 1 }]);
    const inputs = toImportInputs(result, { 'expense:bubble tea': 'cat-food' }, false);
    expect(inputs.map((input) => [input.categoryId, input.description])).toEqual([
      ['cat-food', 'Chicken rice'], ['cat-food', 'Bubble tea'], ['cat-salary', 'November pay'],
    ]);
    expect(toImportInputs(result, {}, false)[1].categoryId).toBeNull();
  });

  it('flags rows already recorded as duplicates and leaves them out unless included', () => {
    const existing = [{ date: '2026-11-05', amount: '4.50', transactionType: 'expense', description: 'chicken rice' }];
    const { result } = preview(moneyManager, { existing });
    expect(result.duplicates).toBe(1);
    expect(toImportInputs(result, {}, false)).toHaveLength(2);
    expect(toImportInputs(result, {}, true)).toHaveLength(3);
  });

  it('warns when rows get the wrong type for their category, as when every positive amount reads as income', () => {
    expect(preview(moneyManager).result.typeMismatch).toBeNull();
    const { result } = preview(moneyManager, { typeMode: 'income' });
    expect(result.typeMismatch).toEqual({ rows: 1, names: ['Food'], transactionType: 'income' });
    const [, ...rows] = parseCsv(moneyManager);
    expect(hasNegativeAmounts(rows, 4)).toBe(false);
    expect(hasNegativeAmounts([['-3.20']], 0)).toBe(true);
  });

  it('uses the sign for the type when there is no type column', () => {
    const { result } = preview('Date,Amount,Note\n2026-11-01,-12.30,Lunch\n2026-11-02,100,Refund');
    expect(result.rows.map((row) => [row.transactionType, row.amount])).toEqual([['expense', 12.3], ['income', 100]]);
  });

  it('round trips FireBuddy’s own export, formula guard included', () => {
    const transactions = [
      { id: 't1', userId: 'u', categoryId: 'cat-food', accountId: 'acc-cash', description: '=SUM(A1)', amount: '6.20', date: '2026-10-02', transactionType: 'expense', createdAt: '2026-10-02T00:00:00Z', updatedAt: '2026-10-02T00:00:00Z', tagIds: [] },
      { id: 't2', userId: 'u', categoryId: 'cat-salary', accountId: 'acc-dbs', description: 'October pay', amount: '4500', date: '2026-10-25', transactionType: 'income', createdAt: '2026-10-25T00:00:00Z', updatedAt: '2026-10-25T00:00:00Z', tagIds: [] },
    ];
    const csv = buildTransactionCsv(transactions, categories.map((category) => ({ ...category, userId: null, icon: '', color: '', monthlyBudget: '0', isDefault: false, createdAt: '' })), accounts.map((account) => ({ ...account, userId: 'u', type: 'cash', color: '', lastFour: null, isDefault: false })));
    const { result } = preview(csv);
    expect(toImportInputs(result, {}, false)).toEqual([
      { date: '2026-10-02', transactionType: 'expense', amount: '6.20', description: '=SUM(A1)', categoryId: 'cat-food', accountId: 'acc-cash', tagIds: [] },
      { date: '2026-10-25', transactionType: 'income', amount: '4500.00', description: 'October pay', categoryId: 'cat-salary', accountId: 'acc-dbs', tagIds: [] },
    ]);
    // Importing the same file again finds both already recorded.
    expect(preview(csv, { existing: transactions }).result.duplicates).toBe(2);
  });

  it('reads the template it hands out', () => {
    const { result } = preview(buildImportTemplateCsv(), { today: '2026-12-31' });
    expect(result.ready).toBe(2);
    expect(result.rows.map((row) => row.date)).toEqual(['2026-11-01', '2026-11-25']);
  });
});

describe('category names and balance adjustments from other apps', () => {
  it('matches category names with emoji to the plain FireBuddy name', () => {
    const { result } = preview('Date,Type,Amount,Category\n2026-11-01,Expense,5,🍜 Food\n2026-11-01,Income,9,💰Salary\n2026-11-02,Expense,2,🧘🏼 Health');
    expect(result.matchedCategories).toEqual({ 'expense:food': 'cat-food', 'income:salary': 'cat-salary' });
    expect(result.unknownCategories.map((item) => item.name)).toEqual(['🧘🏼 Health']);
    expect(result.rows.map((row) => row.description)).toEqual(['Food', 'Salary', 'Health']);
  });
  it('leaves money put into investments out, but keeps investment income', () => {
    const { result } = preview('Date,Type,Amount,Category\n2026-11-01,Expense,500,💹 Investments\n2026-11-02,Income,20,Investments\n2026-11-03,Expense,4,Food');
    expect(result.skippedByReason).toEqual({ investment: 1 });
    expect(result.rows.map((row) => row.status)).toEqual(['skipped', 'ready', 'ready']);
    expect(result.unknownCategories.map((item) => item.key)).toEqual(['income:investments']);
  });

  it('records investments as Wealth contributions, or as spending when chosen', () => {
    const text = 'Date,Type,Amount,Category,Note\n2026-10-01,Expense,500,Investments,Syfe\n2026-11-01,Expense,300,Investments,\n2026-11-03,Expense,4,Food,';
    const held = preview(text).result;
    expect(held.investments).toEqual({ rows: 2, total: 800 });
    expect(toImportContributions(held, 'pos-1')).toEqual([
      { wealthPositionId: 'pos-1', contributionDate: '2026-10-01', amount: '500.00', note: 'Syfe' },
      { wealthPositionId: 'pos-1', contributionDate: '2026-11-01', amount: '300.00', note: null },
    ]);
    const existing = [{ wealthPositionId: 'pos-1', contributionDate: '2026-10-01', amount: '500' }];
    expect(toImportContributions(held, 'pos-1', existing).map((item) => item.contributionDate)).toEqual(['2026-11-01']);
    const spent = preview(text, { investments: 'expense' }).result;
    expect(spent.ready).toBe(3);
    expect(spent.investments).toEqual({ rows: 2, total: 800 });
    expect(toImportContributions(spent, 'pos-1')).toEqual([]);
  });

  it('leaves balance adjustments out, by type or by Money Manager’s category name', () => {
    expect(parseImportType('Balance adjustment')).toBe('adjustment');
    expect(parseImportType('Modified Bal.')).toBe('adjustment');
    const { result } = preview('Date,Type,Amount,Category\n2026-11-01,Balance adjustment,500,\n2026-11-01,Income,80,Modified Bal.\n2026-11-01,Expense,3,Food');
    expect(result.skippedByReason).toEqual({ adjustment: 2 });
    expect(result.ready).toBe(1);
  });
});

const fixture = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

describe('Money Manager backup (.mmbak)', () => {
  it('reads tables from a SQLite file, rowid columns and long overflowing notes included', () => {
    const db = openSqliteFile(fixture('money-manager-sample.mmbak'));
    expect(db.tables).toEqual(expect.arrayContaining(['INOUTCOME', 'ZCATEGORY', 'ASSETS', 'CURRENCY']));
    expect(db.readTable('ZCATEGORY').map((row) => [row.ID, row.NAME])).toEqual([[1, '🍜 Food'], [2, 'Lunch'], [3, '💰 Salary'], [4, 'Bubble tea']]);
    const records = db.readTable('INOUTCOME');
    expect(records).toHaveLength(309);
    expect(records.map((row) => row.AID)).toEqual(records.map((_, index) => index + 1));
    expect(records[8].ZCONTENT).toHaveLength(3010);
  });

  it('turns a backup into rows: subcategories roll up, deleted records drop, oldest first', () => {
    const { headers, rows } = readMoneyManagerBackup(fixture('money-manager-sample.mmbak'));
    expect(headers).toEqual(['Date', 'Type', 'Amount', 'Currency', 'Category', 'Note', 'Account']);
    expect(rows).toHaveLength(308);
    const october = rows.filter((row) => row[0] >= '2026-10-01').map((row) => (row[5].length > 40 ? [...row.slice(0, 5), 'long', row[6]] : row));
    expect(october).toEqual([
      ['2026-10-01', 'Balance adjustment', '7924.33', 'SGD', '', 'Modified Bal.', 'Dbs multiplier'],
      ['2026-10-02', 'Expense', '6.2', 'SGD', '🍜 Food', 'Lunch', 'Cash'],
      ['2026-10-03', 'Expense', '3.8', 'SGD', 'Bubble tea', '', 'Cash'],
      ['2026-10-04', 'Expense', '15.0', 'SGD', '🍜 Food', 'long', 'Cash'],
      ['2026-10-05', 'Transfer out', '500.0', 'SGD', '', '', 'Dbs multiplier'],
      ['2026-10-05', 'Transfer in', '500.0', 'SGD', '', '', 'Cash'],
      ['2026-10-07', 'Expense', '12.0', 'EUR', '🍜 Food', 'Paris cafe', 'Cash'],
      ['2026-10-25', 'Income', '4500.0', 'SGD', '💰 Salary', 'October pay', 'Dbs multiplier'],
    ]);
  });

  it('goes through the usual preview with no column choices to make', () => {
    const { headers, rows } = readMoneyManagerBackup(fixture('money-manager-sample.mmbak'));
    const mapping = guessColumnMapping(headers);
    expect(mapping).toEqual({ date: 0, type: 1, amount: 2, currency: 3, category: 4, description: 5, account: 6 });
    const result = buildImportPreview(rows, mapping, { dateOrder: detectDateOrder(rows.map((row) => row[0])), typeMode: guessTypeMode(rows, mapping), ...base });
    expect(result.ready).toBe(304);
    expect(result.skippedByReason).toEqual({ transfer: 2, adjustment: 1, currency: 1 });
    expect(result.unknownCategories.map((item) => item.name)).toEqual(['Bubble tea']);
    const inputs = toImportInputs(result, {}, false);
    expect(inputs.find((input) => input.date === '2026-10-25')).toMatchObject({ transactionType: 'income', amount: '4500.00', categoryId: 'cat-salary', accountId: 'acc-dbs' });
    expect(inputs.find((input) => input.date === '2026-10-02')).toMatchObject({ description: 'Lunch', categoryId: 'cat-food', accountId: 'acc-cash' });
  });

  it('turns away files that are not Money Manager backups', () => {
    expect(() => readMoneyManagerBackup(new TextEncoder().encode('Date,Amount\n2026-11-01,5'))).toThrow(MoneyManagerBackupError);
    const truncated = fixture('money-manager-sample.mmbak').slice(0, 2048);
    expect(() => readMoneyManagerBackup(truncated)).toThrow(MoneyManagerBackupError);
  });

  // Real backups the owner shared stay out of git (local-fixtures/); checked when present.
  const real = ['MM(07-11-2026-164948).mmbak', 'MMGF(18-03-2023-120730).mmbak'].map((name) => new URL(`../local-fixtures/money-manager/${name}`, import.meta.url));
  it.skipIf(!real.every((url) => existsSync(url)))('reads the owner’s real Money Manager backups', () => {
    const [recent, older] = real.map((url) => readMoneyManagerBackup(new Uint8Array(readFileSync(url))).rows);
    expect([recent.length, older.length]).toEqual([36, 35]);
    expect(older.filter((row) => row[1].startsWith('Transfer')).length).toBe(4);
    expect(older.filter((row) => row[1] === 'Balance adjustment').length).toBe(4);
    expect([...recent, ...older].every((row) => /^\d{4}-\d{2}-\d{2}$/.test(row[0]) && row[6])).toBe(true);
  });
});

describe('monthly totals sheets (planners)', () => {
  const planner = [
    ['', 'JAN', 'FEB', 'MAR', 'Total', 'Avg'],
    ['2024'],
    ['Income (aft CPF)', '3,000', '3,000', '3,100', '9,100', '3,033'],
    ['Expense', '500', '420', '0', '920', '306'],
    ['Savings rate', '83%', '86%', '100%', '', ''],
    ['Income'],
    ['Salary after CPF', '3,000', '3,000', '3,000', '9,000', '3,000'],
    ['Interest', '0', '', '100', '100', '33'],
    ['Total Income', '3,000', '3,000', '3,100', '9,100', ''],
    ['Investment'],
    ['Equities', '', '800', '', '800', ''],
    ['Non-Essentials'],
    ['Food', '320.5', '300', '', '620.5', ''],
    ['Cryptocurrency'],
    ['Phone bills', '10', '10', '#DIV/0!', '20', ''],
    ['Total Non-Essentials', '330.5', '310', '0', '', ''],
  ];

  it('turns each filled month into a row on the last day, leaving out summaries, totals and empty cells', () => {
    const read = readMonthlyTotals(planner, 2026);
    expect(read.yearFound).toBe(true);
    expect(read.headers).toEqual(['Date', 'Type', 'Amount', 'Category', 'Note']);
    expect(read.rows).toEqual([
      ['2024-01-31', 'Income', '3000', 'Salary after CPF', 'Salary after CPF, monthly total'],
      ['2024-01-31', 'Expense', '320.5', 'Food', 'Food, monthly total'],
      ['2024-01-31', 'Expense', '10', 'Phone bills', 'Phone bills, monthly total'],
      ['2024-02-29', 'Income', '3000', 'Salary after CPF', 'Salary after CPF, monthly total'],
      ['2024-02-29', 'Expense', '800', 'Investments', 'Equities, monthly total'],
      ['2024-02-29', 'Expense', '300', 'Food', 'Food, monthly total'],
      ['2024-02-29', 'Expense', '10', 'Phone bills', 'Phone bills, monthly total'],
      ['2024-03-31', 'Income', '3000', 'Salary after CPF', 'Salary after CPF, monthly total'],
      ['2024-03-31', 'Income', '100', 'Interest', 'Interest, monthly total'],
    ]);
  });

  it('feeds the usual preview, with investments held for the investment choice', () => {
    const sheet = prepareImportSheet(planner, 2026);
    expect(sheet.layout).toBe('monthly');
    const mapping = guessColumnMapping(sheet.headers);
    expect(mapping).toMatchObject({ date: 0, type: 1, amount: 2, category: 3, description: 4 });
    expect(guessTypeMode(sheet.rows, mapping)).toBe('column');
    const preview = buildImportPreview(sheet.rows, mapping, { dateOrder: 'dmy', typeMode: 'column', batchAccountId: 'acc', accounts: [], categories: [], existing: [], today: '2026-11-08' });
    expect(preview.ready).toBe(8);
    expect(preview.investments).toEqual({ rows: 1, total: 800 });
  });

  it('uses the year in the headings, or the fallback year when the sheet names none', () => {
    const dated = readMonthlyTotals([['Category', 'Jan 2025', 'Feb-25', 'Mar 25'], ['Food', '1', '2', '3']], 2026);
    expect(dated.rows.map((row) => row[0])).toEqual(['2025-01-31', '2025-02-28', '2025-03-31']);
    expect(dated.yearFound).toBe(true);
    const undated = readMonthlyTotals([['Category', 'January', 'February', 'March'], ['Food', '1', '2', '3']], 2023);
    expect(undated.yearFound).toBe(false);
    expect(undated.rows.map((row) => row[0])).toEqual(['2023-01-31', '2023-02-28', '2023-03-31']);
    // With no section headings every row is an expense.
    expect(undated.rows.every((row) => row[1] === 'Expense')).toBe(true);
  });

  it('keeps ordinary transaction files as rows and marks sheets with neither', () => {
    const rows = prepareImportSheet([['Date', 'Amount', 'Month'], ['01/01/2026', '5', 'Jan'], ['02/02/2026', '6', 'Feb']], 2026);
    expect(rows).toMatchObject({ layout: 'rows', recognised: true });
    const other = prepareImportSheet([['Assets', 'Value'], ['CPF', '55,000'], ['Cash', '1,500']], 2026);
    expect(other).toMatchObject({ layout: 'rows', recognised: false });
    expect(readMonthlyTotals([['Assets', 'Value'], ['CPF', '1']], 2026)).toBeNull();
    expect('error' in prepareImportSheet([['Date', 'Amount']], 2026)).toBe(true);
    expect(prepareImportSheet([['', 'JAN', 'FEB', 'MAR'], ['2026'], ['Food'], ['Bills']], 2026)).toEqual({ error: 'This sheet has months but no amounts yet. Fill in some months, then import it.' });
  });
});
