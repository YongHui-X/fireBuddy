/**
 * Category icon identifiers shared by the web and mobile apps. Each app binds these ids to its
 * own lucide package (lucide-react on web, lucide-react-native on mobile); the ids themselves and
 * the legacy two-letter aliases stored on older categories live here so both agree.
 */
export const categoryIconOptions = [
  { id: 'food', label: 'Food & Drink' },
  { id: 'coffee', label: 'Coffee' },
  { id: 'transport', label: 'Transport' },
  { id: 'bus', label: 'Bus' },
  { id: 'car', label: 'Car' },
  { id: 'fuel', label: 'Fuel' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'clothing', label: 'Clothing' },
  { id: 'utilities', label: 'Bills & Utilities' },
  { id: 'housing', label: 'Housing' },
  { id: 'phone', label: 'Phone & Internet' },
  { id: 'health', label: 'Healthcare' },
  { id: 'insurance', label: 'Insurance' },
  { id: 'subscriptions', label: 'Subscriptions' },
  { id: 'fitness', label: 'Fitness' },
  { id: 'entertainment', label: 'Entertainment' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'camera', label: 'Camera' },
  { id: 'travel', label: 'Travel' },
  { id: 'places', label: 'Places' },
  { id: 'education', label: 'Education' },
  { id: 'gifts', label: 'Gifts' },
  { id: 'tech', label: 'Tech' },
  { id: 'banking', label: 'Banking' },
  { id: 'others', label: 'Others' },
  { id: 'shapes', label: 'Others' },
  { id: 'salary', label: 'Salary' },
  { id: 'bonus', label: 'Bonus' },
  { id: 'dividends', label: 'Dividends' },
  { id: 'interest', label: 'Interest' },
  { id: 'income', label: 'Other income' },
] as const;

export type CategoryIconId = (typeof categoryIconOptions)[number]['id'];

export const categoryIconIds: readonly CategoryIconId[] = categoryIconOptions.map((option) => option.id);

/** Two-letter icon codes written by the first Supabase seed. */
export const legacyCategoryIconIds: Record<string, CategoryIconId> = {
  FD: 'food',
  TR: 'transport',
  SH: 'shopping',
  BU: 'utilities',
  HC: 'health',
  EN: 'entertainment',
  TV: 'travel',
  OT: 'shapes',
  NW: 'others',
};

export function isCategoryIconId(value: string): value is CategoryIconId {
  return (categoryIconIds as readonly string[]).includes(value);
}

/** Resolve a stored icon value (modern id or legacy code) to a known id, defaulting to "others". */
export function resolveCategoryIconId(icon?: string | null): CategoryIconId {
  if (!icon) return 'others';
  const mapped = legacyCategoryIconIds[icon] ?? icon;
  return isCategoryIconId(mapped) ? mapped : 'others';
}

/**
 * Swatches offered for a custom category or account: the chart palette first, then the neutral and
 * two more lively tones (mint, periwinkle). Dull and lookalike tones were dropped (31 Oct 2026).
 */
export const categoryColors = [
  '#fe860b',
  '#268bfc',
  '#e5535c',
  '#ac84f9',
  '#e5c226',
  '#3ecce2',
  '#40a449',
  '#f587c3',
  '#7a869a',
  '#4fd1a5',
  '#8fb3ff',
] as const;
