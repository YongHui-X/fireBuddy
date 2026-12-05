import type { Category } from './types';

/**
 * Categorical chart palette for spending categories: eight bright hues, one per built-in category,
 * each from its own colour family (orange, blue, red, purple, yellow, aqua, green, pink), plus a
 * neutral slate for "Others". Re-picked on 31 Oct 2026 (owner): Food, Bills and Travel had all read
 * as orange; then dull browns gave way to lively colours; then Bills and Entertainment were both
 * pink, so no family repeats now. Checked with the dataviz palette validator: neighbouring
 * categories deltaE 20.9 (colour-blind 15.8), every pair in any order at least 14.2. On the dark
 * card (#27282d) every colour passes >= 3:1. Being bright, they sit above the validator's lightness
 * band on purpose, and on white several fall below 3:1, so charts must keep category names beside
 * the colour (legend rows or labels), and icon glyphs use `glyphColor` in the mobile tokens, which
 * darkens them on light cards.
 */
export const CATEGORY_CHART_PALETTE = [
  '#fe860b', // Food: orange
  '#268bfc', // Transport: blue
  '#e5535c', // Shopping: coral red
  '#ac84f9', // Bills: purple
  '#e5c226', // Health: sunny yellow
  '#3ecce2', // Entertainment: aqua
  '#40a449', // Travel: green
  '#f587c3', // Insurance: pink
] as const;

/** Neutral for "Others" and anything uncategorised, so it never competes with a real category. */
export const CATEGORY_NEUTRAL_COLOR = '#7a869a';

/** Default expense category ids; the same values as `demoCategoryIds`, repeated to avoid an import cycle. */
const ID = {
  food: '00000000-0000-4000-8000-000000000001',
  transport: '00000000-0000-4000-8000-000000000002',
  shopping: '00000000-0000-4000-8000-000000000003',
  utilities: '00000000-0000-4000-8000-000000000004',
  health: '00000000-0000-4000-8000-000000000005',
  entertainment: '00000000-0000-4000-8000-000000000006',
  travel: '00000000-0000-4000-8000-000000000007',
  others: '00000000-0000-4000-8000-000000000008',
  insurance: '00000000-0000-4000-8000-000000000014',
} as const;

/** Default expense categories mapped to their palette colour. */
export const DEFAULT_EXPENSE_CATEGORY_COLORS: Readonly<Record<string, string>> = {
  [ID.food]: CATEGORY_CHART_PALETTE[0],
  [ID.transport]: CATEGORY_CHART_PALETTE[1],
  [ID.shopping]: CATEGORY_CHART_PALETTE[2],
  [ID.utilities]: CATEGORY_CHART_PALETTE[3],
  [ID.health]: CATEGORY_CHART_PALETTE[4],
  [ID.entertainment]: CATEGORY_CHART_PALETTE[5],
  [ID.travel]: CATEGORY_CHART_PALETTE[6],
  [ID.insurance]: CATEGORY_CHART_PALETTE[7],
  [ID.others]: CATEGORY_NEUTRAL_COLOR,
};

/**
 * Colours built-in categories wore before: the first mostly-green set, then the 4 Oct 2026 palette
 * (with Insurance's own blue), then two 31 Oct 2026 drafts. A category still wearing one of these moves to today's colour.
 */
const LEGACY_DEFAULT_EXPENSE_COLORS: Readonly<Record<string, readonly string[]>> = {
  [ID.food]: ['#3c8a61', '#d95926', '#d9661f', '#f2803a'],
  [ID.transport]: ['#67b47c', '#3987e5', '#11a1b4', '#2ec4d6'],
  [ID.shopping]: ['#e5b24a', '#d55181', '#8a6e08', '#f0b92b'],
  [ID.utilities]: ['#7baa90', '#c98500', '#3072c1', '#e8649b'],
  [ID.health]: ['#2e9b57', '#199e70', '#d7397b', '#4a8cf0'],
  [ID.entertainment]: ['#8bb89d', '#9085e9', '#5ea529', '#f5a0d8'],
  [ID.travel]: ['#25543d', '#e66767', '#9f5dcb', '#6cc04a'],
  [ID.insurance]: ['#4f6db8', '#158561', '#b47cf7'],
  [ID.others]: ['#a8d3b7'],
};

/**
 * Move saved built-in categories onto the current palette. Only a built-in category still wearing
 * one of its earlier colours changes; a colour the person picked themselves is kept.
 */
export function upgradeDefaultCategoryColors<T extends Pick<Category, 'id' | 'color' | 'isDefault'>>(categories: readonly T[]): T[] {
  return categories.map((category) => {
    const legacy = LEGACY_DEFAULT_EXPENSE_COLORS[category.id];
    const next = DEFAULT_EXPENSE_CATEGORY_COLORS[category.id];
    if (!category.isDefault || !legacy || !next || !legacy.includes(category.color.toLowerCase())) return category;
    return { ...category, color: next };
  });
}
