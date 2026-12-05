import { describe, expect, it } from 'vitest';

import { CATEGORY_CHART_PALETTE, DEFAULT_EXPENSE_CATEGORY_COLORS, INSURANCE_CATEGORY_ID, demoCategoryIds, insuranceCategory, upgradeDefaultCategoryColors } from '../src/index';

describe('category palette', () => {
  it('gives every built-in expense category its own colour', () => {
    const colors = Object.values(DEFAULT_EXPENSE_CATEGORY_COLORS);
    expect(new Set(colors).size).toBe(colors.length);
    expect(insuranceCategory.color).toBe(DEFAULT_EXPENSE_CATEGORY_COLORS[INSURANCE_CATEGORY_ID]);
  });

  it('moves built-in categories off the previous palette', () => {
    const saved = [
      { id: demoCategoryIds.food, color: '#D95926', isDefault: true },
      { id: demoCategoryIds.travel, color: '#e66767', isDefault: true },
      { id: INSURANCE_CATEGORY_ID, color: '#4F6DB8', isDefault: true },
    ];
    expect(upgradeDefaultCategoryColors(saved).map((item) => item.color)).toEqual([CATEGORY_CHART_PALETTE[0], CATEGORY_CHART_PALETTE[6], CATEGORY_CHART_PALETTE[7]]);
  });

  it('keeps a colour the person picked', () => {
    const picked = { id: demoCategoryIds.food, color: '#9f5dcb', isDefault: true };
    expect(upgradeDefaultCategoryColors([picked])).toEqual([picked]);
  });
});
