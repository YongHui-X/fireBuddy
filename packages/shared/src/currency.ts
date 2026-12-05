import { CURRENCIES, currencyPrefix } from './region';

/** Dataset currency meaning. The rate always converts account units to reporting units. */
export interface CurrencySettings {
  accountCurrency: string;
  reportingCurrency: string;
  reportingRate: string;
  rateUpdatedAt: string;
}

/** ISO minor units for the currencies offered by the app. */
export function currencyPrecision(currency: string): number {
  if (!CURRENCIES.includes(currency)) throw new Error('Choose a supported currency.');
  return ['JPY', 'KRW', 'VND'].includes(currency) ? 0 : 2;
}

/** Explicit ISO precision for phone amounts, independent of the legacy web formatter. */
export function formatCurrencyAmount(value: number | string, currency: string, digits = currencyPrecision(currency), signed = false): string {
  const numeric = Number(value);
  const safe = Number.isFinite(numeric) ? Math.abs(numeric) : 0;
  return `${signed && numeric < 0 ? '−' : ''}${currencyPrefix(currency)}${safe.toLocaleString('en-SG', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** Parse a bounded positive decimal exactly, without binary floating point arithmetic. */
function decimal(value: string) {
  value = value.startsWith('.') ? `0${value}` : value;
  value = value.endsWith('.') ? `${value}0` : value;
  if (!/^\d{1,15}(?:\.\d{1,12})?$/.test(value) || !Number.isFinite(Number(value))) throw new Error('Enter a positive decimal amount or rate.');
  const [whole, fraction = ''] = value.split('.');
  const units = BigInt(whole + fraction);
  if (units <= 0n) throw new Error('Amounts and rates must be above zero.');
  return { units, scale: 10n ** BigInt(fraction.length) };
}

/** Round half up once, at the target currency's minor unit. Reject unrepresentable money. */
function rounded(numerator: bigint, denominator: bigint, precision: number, allowZero = false): string {
  const scale = 10n ** BigInt(precision);
  const units = (numerator * scale * 2n + denominator) / (denominator * 2n);
  if ((!allowZero && units === 0n) || units > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Amount is too small or too large for this currency.');
  return precision ? `${units / scale}.${String(units % scale).padStart(precision, '0')}` : String(units);
}

/** Canonical money, rounded using the explicit currency precision. */
export function roundCurrency(amount: string, currency: string): string {
  const value = decimal(amount);
  return rounded(value.units, value.scale, currencyPrecision(currency));
}

/** Convert original money by a manual rate, keeping decimal arithmetic exact until rounding. */
export function convertCurrency(amount: string, rate: string, currency: string): string {
  const value = decimal(amount);
  const conversion = decimal(rate);
  return rounded(value.units * conversion.units, value.scale * conversion.scale, currencyPrecision(currency));
}

/** Effective account units per original unit, for detail labels and CSV exports. */
export function effectiveCurrencyRate(accountAmount: string, originalAmount: string): string {
  const account = decimal(accountAmount);
  const original = decimal(originalAmount);
  return rounded(account.units * original.scale, account.scale * original.units, 12, true).replace(/\.?0+$/, '');
}

/** Validate settings before saving or restoring, never silently relabel a dataset. */
export function createCurrencySettings(accountCurrency: string, reportingCurrency = accountCurrency, reportingRate = '1', now = new Date().toISOString()): CurrencySettings {
  currencyPrecision(accountCurrency);
  currencyPrecision(reportingCurrency);
  decimal(reportingRate);
  if (!Number.isFinite(Date.parse(now))) throw new Error('Invalid rate update time.');
  return { accountCurrency, reportingCurrency, reportingRate: accountCurrency === reportingCurrency ? '1' : reportingRate, rateUpdatedAt: now };
}

/** Defensive backup boundary: missing settings mean legacy confirmation, invalid ones fail. */
export function restoreCurrencySettings(value: unknown): CurrencySettings | null {
  if (value == null) return null;
  if (typeof value !== 'object') throw new Error('Invalid currency settings.');
  const settings = value as CurrencySettings;
  if (![settings.accountCurrency, settings.reportingCurrency, settings.reportingRate, settings.rateUpdatedAt].every((item) => typeof item === 'string')) throw new Error('Invalid currency settings.');
  return createCurrencySettings(settings.accountCurrency, settings.reportingCurrency, settings.reportingRate, settings.rateUpdatedAt);
}

/** Display conversion of a completed total, preserving its sign and permitting zero totals. */
export function reportingAmount(value: number | string, settings: CurrencySettings): string {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) throw new Error('Invalid report amount.');
  if (!numeric) return '0';
  const text = Math.abs(numeric).toFixed(8);
  if (Number(text) === 0) return '0';
  const amount = decimal(text);
  const rate = decimal(settings.reportingRate);
  return `${numeric < 0 ? '-' : ''}${rounded(amount.units * rate.units, amount.scale * rate.scale, currencyPrecision(settings.reportingCurrency), true)}`;
}
