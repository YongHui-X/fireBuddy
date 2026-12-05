import type { AccountType } from './types';
import { accountTypeLabels } from './add-expense';

/** Local calendar date as YYYY-MM-DD, using the device timezone. */
export function getDeviceDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

/** YYYY-MM for a date key, defaulting to today. */
export function getDeviceMonthKey(dateKey = getDeviceDateKey()) {
  return dateKey.slice(0, 7);
}

/** Move a YYYY-MM key forwards or backwards by whole months. */
export function shiftMonthKey(monthKey: string, delta: number) {
  const [year, month] = monthKey.split('-').map(Number);
  const shifted = new Date(year, month - 1 + delta, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`;
}

/** "September 2026" for a YYYY-MM key. */
export function formatMonthLabel(monthKey: string) {
  return new Date(`${monthKey}-01T00:00:00`).toLocaleDateString('en-SG', { month: 'long', year: 'numeric' });
}

/** "Sep 2026" for a YYYY-MM key, for tight rows. */
export function formatShortMonthLabel(monthKey: string) {
  return new Date(`${monthKey}-01T00:00:00`).toLocaleDateString('en-SG', { month: 'short', year: 'numeric' });
}

/** "September" for a YYYY-MM key. */
export function formatMonthName(monthKey: string) {
  return new Date(`${monthKey}-01T00:00:00`).toLocaleDateString('en-SG', { month: 'long' });
}

/** Absolute SGD figure with en-SG grouping, e.g. "S$5,200.00". Sign is the caller's job. */
export function formatSGD(value: number | string, digits = 2) {
  const numeric = typeof value === 'string' ? Number(value) : value;
  const safe = Number.isFinite(numeric) ? Math.abs(numeric) : 0;

  return `S$${safe.toLocaleString('en-SG', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

/**
 * A short amount for tight chart axes: "500k", "1M", "1.2M", "950". The caller adds the currency
 * symbol and sign. Rounds to at most one decimal and drops a trailing ".0".
 */
export function formatCompactNumber(value: number) {
  const abs = Math.abs(Number.isFinite(value) ? value : 0);
  const trim = (n: number) => String(Math.round(n * 10) / 10).replace(/\.0$/, '');
  if (abs >= 999_950_000) return `${trim(abs / 1_000_000_000)}B`;
  if (abs >= 999_950) return `${trim(abs / 1_000_000)}M`;
  if (abs >= 999.5) return `${trim(abs / 1000)}k`;
  return String(Math.round(abs));
}

/** "+ S$148.30" for income, "- S$8.50" for expenses. */
export function formatSignedSGD(value: number | string, transactionType: 'income' | 'expense', digits = 2) {
  return `${transactionType === 'income' ? '+' : '-'} ${formatSGD(value, digits)}`;
}

/** Today, Yesterday, or "Wed, 23 Sept" for a YYYY-MM-DD key. */
export function formatDateLabel(value: string, todayKey = getDeviceDateKey()) {
  const parsed = new Date(`${value}T00:00:00`);
  const today = new Date(`${todayKey}T00:00:00`);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (parsed.toDateString() === today.toDateString()) {
    return 'Today';
  }

  if (parsed.toDateString() === yesterday.toDateString()) {
    return 'Yesterday';
  }

  return parsed.toLocaleDateString('en-SG', {
    day: 'numeric',
    month: 'short',
    weekday: 'short',
  });
}

/** "23 Sept 2026" for a YYYY-MM-DD key, used where the year matters. */
export function formatLongDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-SG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function accountTypeLabel(type: AccountType) {
  return accountTypeLabels[type];
}

/** Up to two initials from a display name, falling back to "FB". */
export function getInitials(name: string) {
  return (
    name
      .split(/[._\s-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'FB'
  );
}

/** Time-of-day greeting without storing another preference. */
export function getGreeting(hour = new Date().getHours()) {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** "23 Sept" for a YYYY-MM-DD key, used in compact period headers. */
export function formatShortDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-SG', {
    day: 'numeric',
    month: 'short',
  });
}

/** Longest last-two-word pair kept together; a longer pair would rather wrap than break mid-word. */
const NO_ORPHAN_MAX_PAIR = 18;

/**
 * Stops a single word sitting alone on the last line (an orphan, e.g. "go."): joins the last two
 * words with a no-break space so they always wrap together. Leaves short text (under three words)
 * and long final pairs alone, and only touches the last line of multi-line text.
 */
export function avoidOrphan(text: string) {
  const match = /^([\s\S]*\S) +(\S+) +(\S+)$/.exec(text);
  if (!match) return text;
  const [, head, secondLast, last] = match;
  if (secondLast.length + 1 + last.length > NO_ORPHAN_MAX_PAIR) return text;
  return `${head} ${secondLast}\u00A0${last}`;
}
