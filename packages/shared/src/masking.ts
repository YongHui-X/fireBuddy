import { CURRENCIES, currencyDigits, formatMoney } from './region';
import type { RagChatMessage } from './types';

/**
 * Client-side twin of `apps/backend/services/ember_masking.py`.
 *
 * A device that keeps the records computes the user's snapshot itself, replaces every figure
 * and user-entered name with a placeholder token plus a coarse band, sends only that, and puts
 * the real values back into the answer. Token kinds: M money, R rate, N months, C custom
 * category, P account or position name, Q an amount typed in the question. Keep the key sets
 * and bands in step with the Python module; the backend prompt describes them to the model.
 */

export const TOKEN_RE = /\{\{\s*([MRNCPQ]\d+)\s*\}\}/g;
const TOKEN_WITH_BAND_RE = /\{\{\s*([MRNCPQ]\d+)\s*\}\}(?:\s*\((?:range|approx\.?|about)[^)]*\))?/g;
export const UNAVAILABLE_FIGURE = '[figure unavailable]';
/** Masked JSON is longer than the raw block because of band text; the backend enforces the same cap. */
export const MAX_MASKED_CONTEXT_CHARS = 3600;

const MONEY_KEYS = new Set([
  'netWorth', 'liabilityTotal', 'monthlyDebtService', 'investableAssets', 'averageMonthlyEssentialSpending',
  'income', 'spending', 'savingsAmount', 'investedAmount', 'debtService', 'fiTarget', 'requiredMonthlyInvestment',
  'total', 'amount', 'difference', 'currentInvestableAssets', 'projectedPortfolio', 'fundingGap', 'targetToday',
  'portfolioToday', 'monthlySpending', 'monthlyContribution', 'cpfMonthlyPayout', 'balance', 'expenseTotal',
  'annualisedSpending', 'emergencyFundTarget3Months', 'emergencyFundTarget6Months', 'totalMonthlyDebtService',
  'monthlyPayment', 'originalPrincipal', 'assetTotal', 'gapFromTodayAssets', 'lastMonthAmount',
]);
const RATIO_KEYS = new Set(['savingsRate', 'progressRate', 'progressRateCapped', 'projectedShareOfTargetAtRetirement', 'progressToday', 'share', 'beforeReturn', 'afterReturn', 'inflation', 'interestRate', 'debtToIncome', 'highestInterestRate']);
const PERCENT_KEYS = new Set(['changePercent']);
const MONTH_KEYS = new Set(['emergencyRunwayMonths', 'emergencyRunwayMonthsWithDebt', 'estimatedMonths', 'monthsRemaining']);
const CATEGORY_KEYS = new Set(['category']);
const TEXT_KEYS = new Set(['title', 'rationale', 'evidence', 'explanation', 'message', 'limitations']);
const PASSTHROUGH_KEYS = new Set([
  'effectiveDate', 'snapshotStatus', 'period', 'start', 'end', 'month', 'fundingStatus', 'status', 'completeness',
  'savingsRateStatus', 'warningCodes', 'code', 'kind', 'label', 'destination', 'ruleId', 'actionType',
  'calculationVersion', 'estimatedFiYear', 'earliestRetirementMonth', 'retirementMonth', 'endAge', 'cpfStartAge',
  'cpfPlan', 'provenance', 'recordCount', 'completedMonths', 'evidencePeriod', 'startDate', 'endDate', 'figure',
  'year', 'value', 'unit', 'availableYears', 'sourceTitle', 'payoffMonth', 'direction',
]);
const NUMERIC_RE = /^-?\d+(?:\.\d+)?$/;

/**
 * Money prefixes the user might type or the snapshot might hold, Singapore's and the general
 * mode's currencies alike, so an amount is scrubbed whichever currency it is written in.
 */
const MONEY_PREFIX = String.raw`(?:S\$|US\$|A\$|C\$|NZ\$|HK\$|NT\$|B\$|MX\$|R\$|CN¥|(?:${CURRENCIES.join('|')})\s?|RM\s?|Rp\s?|€|£|¥|₹|₩|₱|฿|₫|\$)`;
const CURRENCY_RE = new RegExp(String.raw`${MONEY_PREFIX}\s?-?\d[\d,]*(?:\.\d+)?(?:\s?[kKmM]\b)?`, 'g');
const THOUSANDS_RE = /(?<![\d{\w])\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![\d%\w])/g;
/** Any number of 100 or more typed in a question; years are put back by the caller. */
const BARE_NUMBER_RE = /(?<![\d{\w/.,-])\d{3,}(?:\.\d+)?(?![\d\w/-]|[.,]\d|\s?%)/g;
/** "5k", "1.2m", "3 thousand", "2.5 million": an amount written with a scale. */
const SHORTHAND_AMOUNT_RE = /(?<![\d{\w/.,-])\d+(?:\.\d+)?\s?(?:k|m|mil|mio|bn|grand|thousand|million|billion)\b/gi;
/** A small number that is only masked when the words around it make it money ("spend 50", "40 a week"). */
const SMALL_NUMBER_RE = /(?<![\d{\w/.,-])\d{1,2}(?:\.\d+)?(?![\d\w/-]|[.,]\d|\s?%)/g;
const MONEY_LEAD_RE = /\b(?:spend|spends|spent|spending|pay|pays|paid|paying|earn|earns|earned|earning|make|makes|made|making|cost|costs|costing|rent|save|saves|saved|saving|budget|owe|owes|owed|charge|charges|charged|salary|income|allowance|price|bill|fee|fees|worth|lend|lent|borrow|borrowed|invest|invests|invested|investing|contribute|contributed|deposit|deposited|withdraw|withdrew|top(?:ped)? up|transfer|transferred)\s+(?:(?:about|around|roughly|only|just|like|maybe|nearly|almost|over|under|less than|more than|at least|up to|~)\s+)*$/i;
const MONEY_TAIL_RE = /^\s*(?:(?:dollars?|bucks|sgd|usd|cents?)\b|(?:a|an|per|each|every|\/)\s*(?:day|week|month|mth|year|yr|hour|hr)s?\b)/i;
/** Time and count words right after a number mean it is not money: "save 6 months", "pay 3 times". */
const NOT_MONEY_TAIL_RE = /^[\s-]*(?:days?|weeks?|months?|mths?|years?|yrs?|times|x\b|percent|per ?cent|%|years? old|yo\b)/i;
const NUMBER_WORD = '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)';
const SCALE_WORD = '(?:hundred|thousand|million|billion|grand|k)';
/** A run of number words, e.g. "two hundred and fifty", "half a million", "one point two k". */
const WORD_AMOUNT_RE = new RegExp(String.raw`\b(?:${NUMBER_WORD}|${SCALE_WORD}|a|an|and|half|point)(?:[\s-]+(?:${NUMBER_WORD}|${SCALE_WORD}|a|an|and|half|point))*\b`, 'gi');
const NUMBER_WORD_RE = new RegExp(String.raw`\b${NUMBER_WORD}\b`, 'i');
const SCALE_WORD_RE = new RegExp(String.raw`\b${SCALE_WORD}\b`, 'i');
const SCALE_ONLY_RE = /^(?:half[\s-]+(?:a[\s-]+)?)?(?:hundred|thousand|million|billion)$/i;
/** Filler words a run may start or end with that are not part of the amount: "and five thousand a". */
const RUN_EDGE_RE = /^((?:(?:and|a|an)[\s-]+)*)([\s\S]*?)((?:[\s-]+(?:and|a|an|point))*)$/i;
/** Product and index names with numbers in them; they are topics, not amounts. */
const PROTECTED_TERM_RE = /\b(?:S&P\s?500|Nasdaq(?:[\s-]?100)?|FTSE\s?(?:100|250|All-World)|Russell\s?(?:1000|2000|3000)|Nikkei\s?225|Euro\s?Stoxx\s?50|DAX\s?40|CAC\s?40|ASX\s?200|MSCI\s?(?:World|ACWI)|401\s?\(?k\)?|403\s?\(?b\)?|457\s?\(?b\)?|529 plans?)(?!\w)/gi;
const EMAIL_RE =/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Singapore NRIC and FIN: a letter, seven digits and a check letter. */
const NRIC_RE = /\b[STFGM]\d{7}[A-Z]\b/gi;
/** Singapore phone numbers with or without +65 and a space: "+65 9123 4567", "91234567". */
const PHONE_RE = /(?<![\w{+])(?:\+?65[\s-]?)?[3689]\d{3}[\s-]?\d{4}(?![\w])/g;
const MONTH_NAMES = new Set(['jan', 'january', 'feb', 'february', 'mar', 'march', 'apr', 'april', 'may', 'jun', 'june', 'jul', 'july', 'aug', 'august', 'sep', 'sept', 'september', 'oct', 'october', 'nov', 'november', 'dec', 'december']);
const PERCENT_IN_TEXT_RE = /(?<![\w{])-?\d+(?:\.\d+)?\s?%/g;
const AMOUNT_IN_TEXT_RE = new RegExp(String.raw`${MONEY_PREFIX}\s?-?\d[\d,]*(?:\.\d+)?`, 'g');
const MONEY_PREFIX_RE = new RegExp(`^${MONEY_PREFIX}`);

const NAME_STOPLIST = new Set(['cash', 'bank', 'savings', 'cpf', 'investments', 'loan', 'mortgage', 'others', 'other', 'home', 'car', 'salary']);
const MIN_NAME_LENGTH = 4;

export interface MaskingNames {
  accounts?: readonly string[];
  positions?: readonly string[];
  customCategories?: readonly string[];
  /** The on-device nickname, in case the user types it into a question. */
  nickname?: string | null;
}

function isYear(text: string) {
  return /^\d{4}$/.test(text) && Number(text) >= 1900 && Number(text) <= 2100;
}

export function moneyBand(value: number): string {
  const magnitude = Math.abs(value);
  if (magnitude === 0) return 'zero';
  const edges: Array<[number, string]> = [
    [1000, 'under 1k'], [5000, '1k-5k'], [10000, '5k-10k'], [25000, '10k-25k'], [50000, '25k-50k'],
    [100000, '50k-100k'], [250000, '100k-250k'], [500000, '250k-500k'], [1000000, '500k-1M'],
  ];
  let band = 'over 1M';
  for (const [edge, label] of edges) {
    if (magnitude < edge) {
      band = label;
      break;
    }
  }
  return value < 0 ? `negative, ${band}` : band;
}

export function percentBand(percent: number): string {
  const low = Math.floor(percent / 10) * 10;
  if (percent < 0) return `${low} to ${low + 10}%`;
  if (percent > 100) return 'over 100%';
  const floor = low === 100 ? 90 : low;
  return `${floor}-${floor + 10}%`;
}

export function monthsBand(months: number): string {
  if (months < 1) return '0-1 months';
  if (months < 3) return '1-3 months';
  if (months < 6) return '3-6 months';
  if (months < 12) return '6-12 months';
  return 'over 12 months';
}

/**
 * "S$1,240.71", or "S$1,241" with `decimals` 0 to match screens that show whole dollars. Other
 * currencies use their own prefix ("€1,240.71"), and zero-decimal ones never show cents ("¥1,241").
 */
export function formatMaskedMoney(value: number, decimals: 0 | 2 = 2, currency = 'SGD'): string {
  const places = currencyDigits(currency, decimals);
  const rounded = places === 0 ? Math.round(Math.abs(value)) : Math.abs(value);
  const sign = value < 0 && rounded !== 0 ? '-' : '';
  return `${sign}${formatMoney(rounded, currency, places)}`;
}

/**
 * A band the model wrote away from its token, e.g. "{{M1}} this month (range: 1k-5k)". Bands are
 * for the model only, so any left after the tokens are put back are removed.
 */
const STRAY_BAND_RE = /\s*\(range:[^)]*\)/gi;
/** A money band label as the model may write it: "50k-100k", "50k–100k", "1k to 5k". */
const MONEY_BAND = String.raw`(?:under 1k|over 1M|\d+k\s*(?:-|–|—|to)\s*\d+(?:k|M))`;
/** "which falls", "and this is", or nothing, in front of a band clause. */
const BAND_LEAD = String.raw`,?\s*(?:(?:which|and|this|that|it)\s+)*`;
/** A money band label copied on its own after a figure: "S$517 (under 1k)", "(1k-5k)". */
const STRAY_MONEY_BAND_RE = new RegExp(String.raw`\s*\(${MONEY_BAND}\)`, 'gi');
/**
 * A clause that restates a money band: "which falls within the range of 50k-100k". Only the
 * clause goes, so "Your net worth is S$80,000, which falls within the range of 50k-100k." keeps
 * its figure. Percent and month bands are left alone: "3-6 months" is also real guidance text.
 */
const BAND_CLAUSE_RE = new RegExp(String.raw`${BAND_LEAD}(?:falls|sits|lies|is)?\s*(?:with)?in\s+(?:the\s+|a\s+)?range\s+of\s+${MONEY_BAND}`, 'gi');
/** The same clause worded as a bracket: ", which is in the 50k-100k bracket". */
const BRACKET_CLAUSE_RE = new RegExp(String.raw`${BAND_LEAD}(?:falls|sits|lies|is)?\s*(?:with)?in\s+the\s+${MONEY_BAND}\s+(?:bracket|band|range)`, 'gi');
/**
 * The same clause worded with "between": ", which falls between 50k and 100k". It needs a verb,
 * so advice such as "aim for between 50k and 100k" is left alone.
 */
const BETWEEN_CLAUSE_RE = new RegExp(String.raw`${BAND_LEAD}(?:falls|sits|lies|is)\s+(?:somewhere\s+)?between\s+\d+k\s+and\s+\d+(?:k|M)`, 'gi');
/**
 * The same leak for a percent band, but only straight after "which is …": ", which is in the
 * range of 90-100%". Guidance such as "savings rates of 50–70%" has no such lead-in and stays.
 */
const PERCENT_BAND_CLAUSE_RE = /,?\s*which\s+(?:is|falls|sits)\s+(?:with)?in\s+(?:the\s+)?range\s+of\s+\d+\s*-\s*\d+%/gi;
/** The model may state a money band as a prediction after an exact figure. */
const EXPECTED_MONEY_BAND_RE = new RegExp(String.raw`,?\s*which\s+is\s+expected\s+to\s+be\s+${MONEY_BAND}`, 'gi');
/** A projected-share band is internal context, even when written beside an exact portfolio figure. */
const PROJECTED_SHARE_BAND_RE = /,?\s*(?:and\s+)?the\s+projected\s+share\s+of\s+the\s+target\s+at\s+retirement\s+is\s+between\s+\d{1,3}\s*[-–]\s*\d{1,3}%/gi;
/** One of the runway bands the model is given, in any wording: "6-12 months", "6 to 12 months", "6 and 12 months". */
const MONTHS_BAND = String.raw`(?:0(?:-| to | and )1|1(?:-| to | and )3|3(?:-| to | and )6|6(?:-| to | and )12) months`;
/** A figure's place in a band: "within the range of 6 to 12 months", "in the 6-12 months range", "between 6 and 12 months". */
const IN_MONTHS_BAND = String.raw`(?:(?:with)?in\s+(?:the\s+)?(?:range\s+of\s+)?${MONTHS_BAND}(?:\s+range)?|between\s+${MONTHS_BAND})`;
/**
 * A months band after "which is": "17.1 months, which is over 12 months" or "…in the 6-12 months range".
 * Prose answers also write ", which falls within the range of 6 to 12 months." That form must end the
 * clause, so a guideline such as "which is within the 3 to 6 months MoneySense suggests" stays.
 */
const MONTHS_BAND_CLAUSE_RE = new RegExp(
  String.raw`,?\s*which\s+(?:is\s+(?:over 12 months|(?:with)?in\s+the\s+(?:range\s+of\s+)?(?:0-1|1-3|3-6|6-12) months(?:\s+range)?)|(?:is|falls|sits|lies)\s+${IN_MONTHS_BAND}(?=[.,;:]|$))`,
  'gim',
);
/**
 * The band as a step before the real comparison: "it falls within the range of 6 to 12 months, which
 * exceeds the guideline". Dropping the band and its joiner leaves "it exceeds the guideline".
 */
const MONTHS_BAND_STEP_RE = new RegExp(String.raw`\b(?:falls|sits|lies|is)\s+${IN_MONTHS_BAND},?\s+(?:which|and)\s+`, 'gi');
/** The same band as an aside: "7.6 months (which falls within the range of 6 to 12 months)", "(which is between 6 to 12 months)". */
const MONTHS_BAND_ASIDE_RE = new RegExp(String.raw`\s*\(\s*which\s+(?:is|falls|sits|lies)\s+${IN_MONTHS_BAND}\s*\)`, 'gi');
/**
 * Last resort: a sentence that ends by placing the user's figure in a band carries nothing else,
 * "Comparing your runway with the guideline, it falls within the range of 6 to 12 months." The
 * sentence goes. A guideline sentence names no figure of the user's, so "it", "this", "runway" or
 * "fund" must come first.
 */
const MONTHS_BAND_SENTENCE_RE = new RegExp(
  // A dot followed by a digit is a decimal ("7.6 months"), not the end of the sentence.
  String.raw`(?:[^.!?\n]|\.(?=\d))*\b(?:it|this|that|runway|fund)\b(?:[^.!?\n]|\.(?=\d)){0,60}?\b(?:falls|sits|lies|is)\s+${IN_MONTHS_BAND}\s*[.!?][ \t]*`,
  'gi',
);
/** Placeholder-speak the model sometimes keeps: "Your income is represented by S$5,200." */
const REPRESENTED_BY_RE = /\b(?:is\s+)?represented\s+by\s+(?:the\s+)?(?:placeholder\s+|[a-z]+[A-Z][A-Za-z]*\s+(?:ratio\s+|figure\s+|value\s+)?(?:of\s+)?)?(?=S\$|\$|\d)/g;
/** The range wording inside a sentence that also holds a real figure: "… and the range is 50k-100k". */
const BAND_PHRASE_RE = new RegExp(String.raw`,?\s*(?:(?:and|with|but)\s+)?(?:(?:the|a|its|your)\s+)?range\s+(?:is|of|being)?\s*${MONEY_BAND}`, 'gi');
const REAL_FIGURE_RE = /S\$\s?\d|\d(?:\.\d+)?%|\d(?:\.\d+)? months/;

/**
 * A sentence that mentions a money band. If it also states a real figure ("Your net worth is
 * S$75,000 and the range is 50k-100k."), only the range wording goes; a sentence that is nothing
 * but the range ("The range for your net worth is 50k-100k.") goes entirely.
 */
function stripBandSentence(sentence: string) {
  return REAL_FIGURE_RE.test(sentence) ? sentence.replace(BAND_PHRASE_RE, '') : '';
}

/** A short sentence that only restates a money band: "The range for your net worth is 50k-100k." */
const BAND_SENTENCE_RE = new RegExp(String.raw`[^.\n]*\brange\b[^.\n]{0,40}\b${MONEY_BAND}\b[^.\n]*\.?`, 'gi');
/** A months or percent band right after its own figure: "17.1 months (over 12 months)", "77.4% (70-80%)". */
const FIGURE_BAND_RE = /(\d(?:\.\d+)? months|\d(?:\.\d+)?%)\s*\((?:0-1 months|1-3 months|3-6 months|6-12 months|over 12 months|\d+-\d+%|over 100%)\)/gi;
/** A bullet left empty once its band clause is gone, e.g. "- ." */
const EMPTY_BULLET_RE = /^[ \t]*-[ \t]*(?:(?:this|that|it)(?:[ \t]+(?:total|figure|amount|value|number))?)?[ \t]*[.,;:]?[ \t]*(?:\r?\n|$)/gim;

export interface MaskingOptions {
  /** Show money as whole dollars when the real values are put back, like the app's own screens. */
  wholeDollars?: boolean;
  /** ISO currency the restored figures are written in; SGD when unset. */
  currency?: string;
}

/** Whether the words around a number make it an amount of money rather than an age, count or duration. */
function isMoneyContext(before: string, after: string) {
  if (NOT_MONEY_TAIL_RE.test(after)) return false;
  return MONEY_LEAD_RE.test(before) || MONEY_TAIL_RE.test(after);
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Token map for one request. Deterministic: the same value always gets the same token. */
export class MaskingSession {
  private readonly tokens = new Map<string, string>();
  private readonly values = new Map<string, string>();
  private readonly counters = new Map<string, number>();
  private readonly categoryNames = new Map<string, string>();
  private readonly namePatterns: Array<{ pattern: RegExp; kind: 'P' | 'C'; real: string }> = [];
  private readonly moneyDecimals: 0 | 2;
  private readonly currency: string;

  constructor(names: MaskingNames = {}, options: MaskingOptions = {}) {
    this.moneyDecimals = options.wholeDollars ? 0 : 2;
    this.currency = options.currency ?? 'SGD';
    for (const name of names.customCategories ?? []) this.categoryNames.set(name.toLowerCase(), name);
    const protectedNames: Array<[string, 'P' | 'C']> = [
      ...[...(names.accounts ?? []), ...(names.positions ?? [])].map((name): [string, 'P' | 'C'] => [name, 'P']),
      ...(names.customCategories ?? []).map((name): [string, 'P' | 'C'] => [name, 'C']),
    ];
    for (const [name, kind] of protectedNames.sort((left, right) => right[0].length - left[0].length)) {
      const cleaned = name.trim();
      if (cleaned.length < MIN_NAME_LENGTH || NAME_STOPLIST.has(cleaned.toLowerCase())) continue;
      this.namePatterns.push({ pattern: new RegExp(`(?<!\\w)${escapeRegExp(cleaned)}(?!\\w)`, 'gi'), kind, real: cleaned });
    }
    // Nicknames are often short ("Mei"), so three letters count, matched as typed so "mei" in a word list is not caught.
    const nickname = names.nickname?.trim() ?? '';
    const lower = nickname.toLowerCase();
    if (nickname.length >= 3 && !NAME_STOPLIST.has(lower) && !MONTH_NAMES.has(lower)) {
      const flags = nickname.length >= MIN_NAME_LENGTH ? 'gi' : 'g';
      this.namePatterns.push({ pattern: new RegExp(`(?<!\\w)${escapeRegExp(nickname)}(?!\\w)`, flags), kind: 'P', real: nickname });
    }
  }

  tokenFor(kind: string, value: string): string {
    const key = `${kind}\u0000${value}`;
    const existing = this.tokens.get(key);
    if (existing) return existing;
    const count = (this.counters.get(kind) ?? 0) + 1;
    this.counters.set(kind, count);
    const token = `{{${kind}${count}}}`;
    this.tokens.set(key, token);
    this.values.set(`${kind}${count}`, value);
    return token;
  }

  private moneyToken(raw: string) {
    const value = Number(raw);
    if (!Number.isFinite(value)) return this.maskText(raw);
    return `${this.tokenFor('M', formatMaskedMoney(value, this.moneyDecimals, this.currency))} (range: ${moneyBand(value)})`;
  }

  private ratioToken(raw: string) {
    const value = Number(raw);
    if (!Number.isFinite(value)) return this.maskText(raw);
    const percent = value * 100;
    return `${this.tokenFor('R', `${percent.toFixed(1)}%`)} (range: ${percentBand(percent)})`;
  }

  private percentToken(raw: string) {
    const value = Number(raw);
    if (!Number.isFinite(value)) return this.maskText(raw);
    return `${this.tokenFor('R', `${value.toFixed(1)}%`)} (range: ${percentBand(value)})`;
  }

  private monthsToken(raw: string) {
    const value = Number(raw);
    if (!Number.isFinite(value)) return this.maskText(raw);
    return `${this.tokenFor('N', `${value.toFixed(1)} months`)} (range: ${monthsBand(value)})`;
  }

  private categoryToken(raw: string) {
    const real = this.categoryNames.get(raw.toLowerCase());
    return real ? this.tokenFor('C', real) : raw;
  }

  /** Masked copy of a facts block. Unknown numeric strings are masked as money (fail closed). */
  maskFacts<T>(facts: T): T {
    return this.maskValue(null, facts) as T;
  }

  private maskValue(key: string | null, value: unknown): unknown {
    if (Array.isArray(value)) return value.map((item) => this.maskValue(key, item));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([child, item]) => [child, this.maskValue(child, item)]));
    }
    if (typeof value !== 'string') return value;
    if (key !== null && PASSTHROUGH_KEYS.has(key)) return value;
    if (key !== null && MONEY_KEYS.has(key)) return this.moneyToken(value);
    if (key !== null && RATIO_KEYS.has(key)) return this.ratioToken(value);
    if (key !== null && PERCENT_KEYS.has(key)) return this.percentToken(value);
    if (key !== null && MONTH_KEYS.has(key)) return this.monthsToken(value);
    if (key !== null && CATEGORY_KEYS.has(key)) return this.categoryToken(value);
    if (key !== null && TEXT_KEYS.has(key)) return this.maskText(value);
    if (NUMERIC_RE.test(value)) return this.moneyToken(value);
    return this.maskText(value);
  }

  /** Mask money amounts (any listed currency), percentages and registered names inside a sentence. */
  maskText(text: string): string {
    if (!text) return text;
    let masked = text.replace(AMOUNT_IN_TEXT_RE, (match) => {
      const value = Number(match.replace(MONEY_PREFIX_RE, '').replace(/,/g, '').trim());
      return Number.isFinite(value) ? `${this.tokenFor('M', formatMaskedMoney(value, this.moneyDecimals, this.currency))} (range: ${moneyBand(value)})` : match;
    });
    masked = masked.replace(PERCENT_IN_TEXT_RE, (match) => {
      const value = Number(match.replace('%', '').trim());
      return Number.isFinite(value) ? `${this.tokenFor('R', `${value}%`)} (range: ${percentBand(value)})` : match;
    });
    return this.maskNames(masked);
  }

  private maskNames(text: string) {
    let out = text;
    for (const { pattern, kind, real } of this.namePatterns) {
      out = out.replace(pattern, () => this.tokenFor(kind, real));
    }
    return out;
  }

  /**
   * Replace what the user typed that could identify them or their money: their own names, emails,
   * NRIC or FIN numbers, phone numbers, and amounts in any form ("S$1,200", "5k", "800", "five
   * thousand", "spend 50"). Years, dates, percentages, ages and durations below 100 and default
   * category names stay, because DouDou needs them to understand the question.
   */
  scrubQuestion(text: string): string {
    if (!text) return text;
    const quantity = (match: string) => (isYear(match) ? match : this.tokenFor('Q', match));
    // Set protected terms aside as single private-use characters so no number rule can touch them.
    const kept: string[] = [];
    let scrubbed = text.replace(PROTECTED_TERM_RE, (term) => String.fromCharCode(0xe000 + kept.push(term) - 1));
    // Identifiers, then names, so a name with digits in it ("OCBC 360") becomes one token.
    scrubbed = scrubbed.replace(EMAIL_RE, quantity);
    scrubbed = scrubbed.replace(NRIC_RE, quantity);
    scrubbed = scrubbed.replace(PHONE_RE, quantity);
    scrubbed = this.maskNames(scrubbed);
    scrubbed = scrubbed.replace(CURRENCY_RE, quantity);
    scrubbed = scrubbed.replace(SHORTHAND_AMOUNT_RE, quantity);
    scrubbed = scrubbed.replace(THOUSANDS_RE, quantity);
    scrubbed = scrubbed.replace(BARE_NUMBER_RE, quantity);
    scrubbed = scrubbed.replace(WORD_AMOUNT_RE, (run: string, offset: number, whole: string) => this.scrubWordAmount(run, offset, whole));
    scrubbed = scrubbed.replace(SMALL_NUMBER_RE, (match: string, offset: number, whole: string) => (
      isMoneyContext(whole.slice(0, offset), whole.slice(offset + match.length)) ? this.tokenFor('Q', match) : match
    ));
    return scrubbed.replace(/[-]/g, (char) => kept[char.charCodeAt(0) - 0xe000] ?? char);
  }

  /** One run of number words: masked when it has a scale ("five thousand") or reads as money ("fifty a week"). */
  private scrubWordAmount(run: string, offset: number, whole: string) {
    const [, lead = '', amount = '', tail = ''] = RUN_EDGE_RE.exec(run) ?? [];
    const before = whole.slice(0, offset) + lead;
    const after = tail + whole.slice(offset + run.length);
    if (NOT_MONEY_TAIL_RE.test(after)) return run;
    if (!NUMBER_WORD_RE.test(amount)) {
      // Only "a hundred", "a million" or "half a million"; "a grand plan" and "half my income" stay.
      const bareScale = SCALE_ONLY_RE.test(amount) && (lead.length > 0 || /^half\b/i.test(amount));
      return bareScale ? `${lead}${this.tokenFor('Q', amount)}${tail}` : run;
    }
    if (!SCALE_WORD_RE.test(amount) && !isMoneyContext(before, after)) return run;
    return `${lead}${this.tokenFor('Q', amount)}${tail}`;
  }

  scrubHistory(history: readonly RagChatMessage[]): RagChatMessage[] {
    return history.map((message) => ({ ...message, content: this.scrubQuestion(message.content) }));
  }

  /**
   * Unmask an answer that is still streaming in. A placeholder or its "(range: …)" band can be
   * split across chunks ("{{M" … "1}} (ran" … "ge: 1k-5k)"), so the unfinished tail is held back
   * until it closes; the rest is unmasked as usual. Call `unmask` on the full text at the end.
   */
  unmaskPartial(text: string): string {
    let safe = text;
    const openToken = safe.lastIndexOf('{{');
    if (openToken >= 0 && safe.indexOf('}}', openToken) < 0) safe = safe.slice(0, openToken);
    const openBracket = safe.lastIndexOf('(');
    if (openBracket >= 0 && safe.indexOf(')', openBracket) < 0) safe = safe.slice(0, openBracket);
    return this.unmask(safe);
  }

  /**
   * Put the real values back. A token the session never issued becomes a neutral marker, and any
   * "(range: …)" band the model left elsewhere in the sentence is removed.
   */
  unmask(text: string | null | undefined): string {
    if (!text) return '';
    return text
      .replace(TOKEN_WITH_BAND_RE, (_match, id: string) => this.values.get(id) ?? UNAVAILABLE_FIGURE)
      .replace(STRAY_BAND_RE, '')
      .replace(STRAY_MONEY_BAND_RE, '')
      .replace(BAND_CLAUSE_RE, '')
      .replace(BRACKET_CLAUSE_RE, '')
      .replace(BETWEEN_CLAUSE_RE, '')
      .replace(PERCENT_BAND_CLAUSE_RE, '')
      .replace(EXPECTED_MONEY_BAND_RE, '')
      .replace(PROJECTED_SHARE_BAND_RE, '')
      .replace(MONTHS_BAND_STEP_RE, '')
      .replace(MONTHS_BAND_CLAUSE_RE, '')
      .replace(MONTHS_BAND_ASIDE_RE, '')
      .replace(MONTHS_BAND_SENTENCE_RE, '')
      .replace(REPRESENTED_BY_RE, 'is ')
      .replace(BAND_SENTENCE_RE, stripBandSentence)
      .replace(FIGURE_BAND_RE, '$1')
      .replace(EMPTY_BULLET_RE, '')
      // A months value already ends in "months"; the model often writes "{{N1}} months" as well.
      .replace(/(\d months) months\b/g, '$1');
  }

  /** `unmask` for a finished answer: also drops the trailing spaces and blank tail the clean-ups can leave. */
  unmaskFinal(text: string | null | undefined): string {
    return this.unmask(text).replace(/[ \t]+$/gm, '').replace(/\n+$/, '');
  }
}
