import { describe, expect, it } from 'vitest';

import { isOwnCategoryName } from '../src/index';

describe('isOwnCategoryName', () => {
  it('treats added categories as the person\'s own words', () => {
    expect(isOwnCategoryName({ name: 'Coffee', isDefault: false })).toBe(true);
  });

  it('keeps shipped built-in names, long or short, as not their own', () => {
    for (const name of ['Food', 'Food & Drink', 'Bills', 'Other', 'Govt money', 'Insurance']) {
      expect(isOwnCategoryName({ name, isDefault: true })).toBe(false);
    }
  });

  it('treats a renamed built-in as their own words, so DouDou masks it', () => {
    expect(isOwnCategoryName({ name: 'Makan', isDefault: true })).toBe(true);
  });
});
