import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExchangeRateClient } from './exchange-rates';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));
const today = Date.parse('2026-10-26T12:00:00Z');
const day = 86_400_000;
const response = (data: unknown, ok = true) => ({ ok, json: async () => data }) as Response;
const quote = { date: '2026-10-26', base: 'MYR', quote: 'SGD', rate: 0.31289 };

/** Use a fake public cache and network so tests never contact the rate provider. */
function setup() {
  const cache = new Map<string, string>();
  const storage = { getItem: vi.fn(async (key: string) => cache.get(key) ?? null), setItem: vi.fn(async (key: string, value: string) => { cache.set(key, value); }) };
  const fetcher = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>().mockResolvedValue(response(quote));
  return { cache, storage, fetcher, getRate: createExchangeRateClient(storage, fetcher, () => today) };
}

afterEach(() => vi.useRealTimers());

describe('automatic currency reference rates', () => {
  it('requests only currency codes, caches the rate and shares overlapping requests', async () => {
    const { getRate, fetcher, storage } = setup();
    const [first, second] = await Promise.all([getRate('MYR', 'SGD'), getRate('MYR', 'SGD')]);
    expect(first).toMatchObject({ rate: '0.31289', from: 'MYR', to: 'SGD', cached: false });
    expect(second).toEqual(first);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0][0]).toBe('https://api.frankfurter.dev/v2/rate/MYR/SGD');
    expect(fetcher.mock.calls[0][1]).toMatchObject({ credentials: 'omit', headers: { Accept: 'application/json' } });
    expect(fetcher.mock.calls[0][1]).not.toHaveProperty('body');
    expect(await getRate('MYR', 'SGD')).toMatchObject({ rate: '0.31289', cached: true });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(storage.setItem).toHaveBeenCalledOnce();
  });

  it('does not access storage or the network for the setup currency', async () => {
    const { getRate, fetcher, storage } = setup();
    expect((await getRate('SGD', 'SGD')).rate).toBe('1');
    expect(fetcher).not.toHaveBeenCalled();
    expect(storage.getItem).not.toHaveBeenCalled();
  });

  it('uses a recent cached public rate offline and rejects an expired one', async () => {
    const { getRate, fetcher, cache } = setup();
    const cached = { from: 'MYR', to: 'SGD', rate: '0.31', date: '2026-10-23', fetchedAt: today - 2 * day };
    cache.set('firebuddy_mobile_fx_v1_MYR_SGD', JSON.stringify(cached));
    fetcher.mockRejectedValue(new Error('offline'));
    expect(await getRate('MYR', 'SGD')).toMatchObject({ rate: '0.31', cached: true });
    cache.set('firebuddy_mobile_fx_v1_MYR_SGD', JSON.stringify({ ...cached, fetchedAt: today - 9 * day }));
    await expect(getRate('MYR', 'SGD')).rejects.toThrow('Exchange estimate unavailable');
  });

  it.each([0, -1, Infinity, NaN, '0.31'])('rejects invalid provider rates: %s', async (rate) => {
    const { getRate, fetcher } = setup();
    fetcher.mockResolvedValue(response({ ...quote, rate }));
    await expect(getRate('MYR', 'SGD')).rejects.toThrow('Exchange estimate unavailable');
  });

  it('rejects the wrong currency pair, stale data and failed HTTP responses', async () => {
    const { getRate, fetcher } = setup();
    for (const data of [{ ...quote, quote: 'USD' }, { ...quote, date: '2025-01-01' }]) {
      fetcher.mockResolvedValue(response(data));
      await expect(getRate('MYR', 'SGD')).rejects.toThrow('Exchange estimate unavailable');
    }
    fetcher.mockResolvedValue(response({}, false));
    await expect(getRate('MYR', 'SGD')).rejects.toThrow('Exchange estimate unavailable');
  });

  it('ignores corrupt storage and still returns a rate when the cache write fails', async () => {
    const { getRate, cache, storage } = setup();
    cache.set('firebuddy_mobile_fx_v1_MYR_SGD', 'bad json');
    storage.setItem.mockRejectedValue(new Error('storage full'));
    expect((await getRate('MYR', 'SGD')).rate).toBe('0.31289');
  });

  it('bounds stalled lookups and allows a retry', async () => {
    vi.useFakeTimers();
    const { getRate, fetcher } = setup();
    fetcher.mockImplementationOnce(() => new Promise(() => undefined));
    const pending = expect(getRate('MYR', 'SGD')).rejects.toThrow('Exchange estimate unavailable');
    await vi.advanceTimersByTimeAsync(8001);
    await pending;
    expect((await getRate('MYR', 'SGD')).rate).toBe('0.31289');
  });
});
