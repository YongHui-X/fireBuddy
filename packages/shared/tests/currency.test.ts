import { describe, expect, it } from 'vitest';
import { CURRENCIES, MaskingSession, buildPersonalSnapshot, buildTransactionCsv, convertCurrency, createCurrencySettings, createLocalTransaction, createRecurringRule, createTransactionDraft, currencyPrecision, decryptBackup, draftToCreateInput, effectiveCurrencyRate, encryptBackup, formatCurrencyAmount, materialiseRecurring, parseBackupFile, reportingAmount, restoreCurrencySettings, roundCurrency, validateTransactionDraft, BACKUP_FORMAT } from '../src/index';

const input = { accountId: 'cash', categoryId: 'food', transactionType: 'expense' as const, amount: '30.00', originalAmount: '100.00', originalCurrency: 'MYR', description: 'Lunch abroad', date: '2026-10-01', tagIds: [] };
const transaction = createLocalTransaction(input, 'local');

describe('exact offline currency arithmetic', () => {
  it('rounds decimals half up without binary floating point error', () => {
    expect(roundCurrency('1.005', 'SGD')).toBe('1.01');
    expect(convertCurrency('100', '0.30', 'SGD')).toBe('30.00');
    expect(convertCurrency('0.1', '0.2', 'SGD')).toBe('0.02');
    expect(convertCurrency('100', '.3', 'SGD')).toBe('30.00');
    expect(roundCurrency('.5', 'SGD')).toBe('0.50');
    expect(roundCurrency('1.', 'SGD')).toBe('1.00');
    expect(convertCurrency('100', '1.005', 'JPY')).toBe('101');
    expect(effectiveCurrencyRate('30', '100')).toBe('0.3');
    expect(effectiveCurrencyRate('1', '3')).toBe('0.333333333333');
  });

  it('defines precision for every offered currency, including ISO minor units', () => {
    for (const currency of CURRENCIES) expect([0, 2]).toContain(currencyPrecision(currency));
    for (const currency of ['JPY', 'KRW', 'VND']) expect(roundCurrency('123.5', currency)).toBe('124');
    for (const currency of ['SGD', 'MYR', 'IDR', 'KHR', 'MMK']) expect(roundCurrency('123.5', currency)).toBe('123.50');
    expect(formatCurrencyAmount('123.50', 'IDR')).toBe('Rp123.50');
    expect(formatCurrencyAmount('123', 'JPY')).toBe('¥123');
  });

  it.each(['', '0', '-1', 'NaN', 'Infinity', '1e2', '0x12', '1.2.3', '1,000', ' 2 ', '0.0000000000001'])('rejects invalid rates: %s', (rate) => {
    expect(() => convertCurrency('100', rate, 'SGD')).toThrow();
    expect(() => createCurrencySettings('SGD', 'MYR', rate)).toThrow();
  });

  it('rejects zero rounded conversions and values beyond safe minor units', () => {
    expect(() => convertCurrency('0.01', '0.01', 'SGD')).toThrow();
    expect(() => roundCurrency('0.4', 'JPY')).toThrow();
    expect(() => convertCurrency('999999999999999', '100', 'SGD')).toThrow();
    expect(() => roundCurrency('10', 'XXX')).toThrow();
  });
});

describe('foreign transaction lifecycle', () => {
  it.each(['expense', 'income'] as const)('preserves original and charged amounts for %s edits and duplication', (transactionType) => {
    const draft = { ...createTransactionDraft({ accounts: [], categories: [], from: { ...transaction, transactionType } }), accountCurrency: 'SGD' };
    expect(validateTransactionDraft(draft)).toEqual({});
    expect(draftToCreateInput(draft)).toMatchObject({ amount: '30.00', originalAmount: '100.00', originalCurrency: 'MYR', transactionType });
    const duplicated = createLocalTransaction(draftToCreateInput(draft), 'local');
    expect(duplicated.originalAmount).toBe('100.00');
    expect(duplicated.amount).toBe('30.00');
    expect(draftToCreateInput({ ...draft, originalCurrency: null })).toMatchObject({ originalAmount: null, originalCurrency: null });
  });

  it('rejects incomplete foreign drafts and keeps actual charges authoritative', () => {
    const draft = { ...createTransactionDraft({ accounts: [], categories: [], from: transaction }), accountCurrency: 'SGD' };
    expect(validateTransactionDraft({ ...draft, originalAmount: '' }).amount).toBeTruthy();
    expect(validateTransactionDraft({ ...draft, amount: 'Infinity' }).amount).toBeTruthy();
    expect(draftToCreateInput({ ...draft, amount: '31.75' }).amount).toBe('31.75');
    const ordinary = draftToCreateInput({ ...draft, originalCurrency: null, originalAmount: null });
    expect(ordinary.amount).toBe('30.00');
  });

  it('repeats fixed amounts through missed periods and never recalculates historical rates', () => {
    const rule = createRecurringRule(input, 'monthly', null, 'repeat', '2026-10-01');
    const due = materialiseRecurring([rule], '2026-12-02', '2026-12-02');
    expect(due.inputs).toHaveLength(2);
    expect(due.inputs.every((item) => item.amount === '30.00' && item.originalAmount === '100.00' && item.originalCurrency === 'MYR')).toBe(true);
    expect(materialiseRecurring(due.rules, '2026-12-02', '2026-12-02').inputs).toEqual([]);
  });
});

describe('reporting, backup and privacy boundaries', () => {
  it('converts completed totals and preserves zero, sign and stored records', () => {
    const settings = createCurrencySettings('SGD', 'MYR', '3.333', '2026-10-25T00:00:00Z');
    const before = JSON.stringify(transaction);
    expect(reportingAmount('30.00', settings)).toBe('99.99');
    expect(reportingAmount('-30.00', settings)).toBe('-99.99');
    expect(reportingAmount(0, settings)).toBe('0');
    expect(reportingAmount(0.000000001, settings)).toBe('0');
    expect(reportingAmount('0.001', settings)).toBe('0.00');
    expect(JSON.stringify(transaction)).toBe(before);
    expect(createCurrencySettings('SGD', 'SGD', '3').reportingRate).toBe('1');
    expect(restoreCurrencySettings(undefined)).toBeNull();
    expect(() => restoreCurrencySettings({ accountCurrency: 'USD' })).toThrow();
  });

  it('carries currency meaning and both amounts through the encrypted backup', async () => {
    const settings = createCurrencySettings('SGD', 'MYR', '3.3');
    const payload = { format: BACKUP_FORMAT, app: 'mobile' as const, exportedAt: new Date().toISOString(), records: { currencySettings: settings, transactions: [transaction] } };
    const file = await encryptBackup(payload, 'test passphrase', (length) => new Uint8Array(length).fill(3));
    const restored = await decryptBackup(parseBackupFile(JSON.stringify(file)), 'test passphrase');
    expect(restored.records).toEqual(payload.records);
    expect(restoreCurrencySettings(restored.records.currencySettings)).toEqual(settings);
  });

  it('exports explicit account currency and original details while keeping web CSV compatible', () => {
    const csv = buildTransactionCsv([transaction], [], [], [], 'SGD');
    expect(csv.split('\r\n')[0]).toContain('Amount,Category');
    expect(csv).toContain('Account Currency,Original Amount,Original Currency,Account Units Per Original Unit');
    expect(csv).toContain('-30.00');
    expect(csv).toContain('SGD,100.00,MYR,0.3');
    expect(buildTransactionCsv([transaction], [], [], []).split('\r\n')[0]).toContain('Amount (SGD)');
  });

  it('does not include foreign metadata or raw entries in DouDou facts', () => {
    const snapshot = buildPersonalSnapshot({ transactions: [transaction], categories: [], positions: [], snapshots: [], contributions: [], retirementPlan: null, essentialCategoryIds: [] });
    const facts = JSON.stringify(snapshot.facts);
    expect(facts).not.toContain('MYR');
    expect(facts).not.toContain('Lunch abroad');
    expect(facts).not.toContain('originalAmount');
    const session = new MaskingSession({}, { wholeDollars: true, currency: 'USD' });
    const masked = session.scrubQuestion('I spent USD 30');
    expect(masked).not.toContain('30');
    expect(session.unmask(masked)).toBe('I spent USD 30');
    expect(session.unmask(session.maskText('USD 30'))).toContain('US$30');
  });
});
