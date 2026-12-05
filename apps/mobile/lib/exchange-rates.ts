import AsyncStorage from '@react-native-async-storage/async-storage';
import { currencyPrecision } from '@firebuddy/shared';

export interface ExchangeRate {
  from: string;
  to: string;
  rate: string;
  date: string;
  fetchedAt: number;
  cached: boolean;
}

interface RateStorage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<unknown>;
}

const DAY_MS = 86_400_000;
const MAX_CACHE_AGE = 7 * DAY_MS;
const RATE_ERROR = 'Exchange estimate unavailable. Connect to the internet and retry.';

/** Validate both network responses and the public rate cache before using a conversion. */
function readRate(value: unknown, from: string, to: string): ExchangeRate | null {
  if (!value || typeof value !== 'object') return null;
  const entry = value as Partial<ExchangeRate>;
  if (entry.from !== from || entry.to !== to || typeof entry.rate !== 'string'
    || !/^\d+(?:\.\d{1,12})?$/.test(entry.rate) || !Number.isFinite(Number(entry.rate))
    || Number(entry.rate) <= 0 || Number(entry.rate) > 1e12
    || typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)
    || !Number.isFinite(Date.parse(entry.date)) || typeof entry.fetchedAt !== 'number'
    || !Number.isFinite(entry.fetchedAt)) return null;
  return { ...entry, cached: true } as ExchangeRate;
}

/** Fetch currency pairs only, sharing requests and caching daily public rates on the phone. */
export function createExchangeRateClient(storage: RateStorage, fetchRate: (url: string, options?: RequestInit) => Promise<Pick<Response, 'ok' | 'json'>> = (...args) => fetch(...args), now = Date.now) {
  const pending = new Map<string, Promise<ExchangeRate>>();

  async function load(from: string, to: string): Promise<ExchangeRate> {
    const key = `firebuddy_mobile_fx_v1_${from}_${to}`;
    let cached: ExchangeRate | null = null;
    try { cached = readRate(JSON.parse(await storage.getItem(key) ?? 'null'), from, to); } catch { /* A bad public cache does not block a fresh rate. */ }
    const age = cached ? now() - cached.fetchedAt : Infinity;
    const rateAge = cached ? now() - Date.parse(cached.date) : Infinity;
    const reusable = cached && age >= 0 && age <= MAX_CACHE_AGE && rateAge >= 0 && rateAge <= MAX_CACHE_AGE + DAY_MS;
    if (cached && reusable && age < DAY_MS) return cached;

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error(RATE_ERROR)); }, 8000);
      });
      const request = async () => {
        // No amounts, account IDs, descriptions, dates or authentication go to the rate provider.
        const response = await fetchRate(`https://api.frankfurter.dev/v2/rate/${from}/${to}`, {
          signal: controller.signal, credentials: 'omit', headers: { Accept: 'application/json' },
        });
        if (!response.ok) throw new Error(RATE_ERROR);
        const data = await response.json();
        const numeric = data?.rate;
        const rate = typeof numeric === 'number' && Number.isFinite(numeric) && numeric > 0 && numeric <= 1e12
          ? numeric.toFixed(12).replace(/\.?0+$/, '') : '';
        const result = readRate({ from: data?.base, to: data?.quote, rate, date: data?.date, fetchedAt: now() }, from, to);
        if (!result || now() - Date.parse(result.date) < -DAY_MS || now() - Date.parse(result.date) > MAX_CACHE_AGE + DAY_MS) throw new Error(RATE_ERROR);
        return { ...result, cached: false };
      };
      const result = await Promise.race([request(), timeout]);
      await storage.setItem(key, JSON.stringify(result)).catch(() => undefined);
      return result;
    } catch {
      if (cached && reusable) return cached;
      throw new Error(RATE_ERROR);
    } finally { clearTimeout(timer); }
  }

  return async (from: string, to: string): Promise<ExchangeRate> => {
    currencyPrecision(from);
    currencyPrecision(to);
    if (from === to) return { from, to, rate: '1', date: new Date(now()).toISOString().slice(0, 10), fetchedAt: now(), cached: false };
    const key = `${from}:${to}`;
    const existing = pending.get(key);
    if (existing) return existing;
    const request = load(from, to);
    pending.set(key, request);
    try { return await request; } finally { pending.delete(key); }
  };
}

export const getExchangeRate = createExchangeRateClient(AsyncStorage);
