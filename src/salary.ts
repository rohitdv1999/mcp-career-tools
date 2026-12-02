/**
 * Salary extraction from free text. Deterministic rules only.
 *
 * - Understands ranges ("$120,000 - $150,000", "$120-150k", "$55 to $70 per hour")
 *   and open-ended figures ("up to $140k", "from $90,000").
 * - Tells hourly, daily, weekly, monthly and yearly pay apart and annualizes it.
 * - Skips lines that describe something other than base pay: stipends,
 *   allowances, bonuses, equity, relocation, retirement matching and so on.
 */

export type PayPeriod = "year" | "month" | "week" | "day" | "hour";

export interface SalaryRange {
  min: number | null;
  max: number | null;
  currency: string;
  period: PayPeriod;
  /** True when the period was guessed from the size of the number. */
  period_inferred: boolean;
  annual_min: number | null;
  annual_max: number | null;
  raw: string;
}

export interface IgnoredLine {
  line: string;
  reason: string;
}

export interface SalaryResult {
  ranges: SalaryRange[];
  primary: SalaryRange | null;
  ignored: IgnoredLine[];
}

const ANNUALIZE: Record<PayPeriod, number> = {
  year: 1,
  month: 12,
  week: 52,
  day: 260,
  hour: 2080,
};

const NON_BASE_PAY =
  /\b(stipends?|per diems?|allowances?|reimburse\w*|bonus(?:es)?|sign(?:ing|-on)|relocation|equity|stock|rsus?|401\s?\(?k\)?|match(?:ing)?|commissions?|tuition|budget|credits?|perks?|gift|referral)\b/i;

const CURRENCIES: Record<string, string> = { $: "USD", "£": "GBP", "€": "EUR", USD: "USD", GBP: "GBP", EUR: "EUR", CAD: "CAD" };

const NUM = String.raw`(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(k(?![a-z]))?`;
const CUR = String.raw`(?:[$£€]|(?:USD|GBP|EUR|CAD)\s?)`;
const SEP = String.raw`\s*(?:-|–|—|to)\s*`;
const MONEY = new RegExp(
  String.raw`(${CUR})?\s?${NUM}(?:${SEP}(${CUR})?\s?${NUM})?(?:\s?(USD|GBP|EUR|CAD)\b)?`,
  "gi",
);

const PERIOD_AFTER =
  /^\s*(?:\/|per\b|an?\b|each\b|every\b)\s*(hour|hr|h|year|yr|annum|month|mo|week|wk|day)\b|^\s*(hourly|annually|yearly|monthly|weekly|daily)\b/i;
const PERIOD_LINE: Array<[RegExp, PayPeriod]> = [
  [/\b(hourly|per hour|an hour|\/\s?h(?:ou)?r|\/hour)\b/i, "hour"],
  [/\b(annual|annually|yearly|per year|per annum|a year|\/\s?yr|\/year|base salary)\b/i, "year"],
  [/\b(monthly|per month|a month|\/month)\b/i, "month"],
  [/\b(weekly|per week|a week|\/week)\b/i, "week"],
  [/\b(daily|per day|day rate|a day|\/day)\b/i, "day"],
];

function periodFromWord(word: string): PayPeriod {
  const w = word.toLowerCase();
  if (w.startsWith("h")) return "hour";
  if (w === "year" || w === "yr" || w === "annum" || w === "annually" || w === "yearly") return "year";
  if (w.startsWith("mo")) return "month";
  if (w.startsWith("w")) return "week";
  return "day";
}

function toNumber(digits: string, k: string | undefined): number {
  const n = Number(digits.replace(/,/g, ""));
  return k ? n * 1000 : n;
}

function guessPeriod(amount: number): PayPeriod {
  if (amount < 400) return "hour";
  if (amount < 1000) return "day";
  if (amount < 20_000) return "month";
  return "year";
}

function parseClause(line: string, context: string): SalaryRange[] {
  const found: SalaryRange[] = [];
  const lead = line.match(/\b(up to|upto|max(?:imum)?(?: of)?|not more than)\b/i);
  const from = line.match(/\b(from|starting at|starts at|minimum of|min(?:imum)?|at least)\b/i);

  for (const m of line.matchAll(MONEY)) {
    const [raw, cur1, n1, k1, cur2, n2, k2, curTail] = m;
    if (n1 === undefined) continue;
    const symbol = (cur1 ?? cur2 ?? "").trim().toUpperCase();
    const code = curTail?.toUpperCase();
    if (!symbol && !code) continue;
    const currency = CURRENCIES[symbol] ?? CURRENCIES[code ?? ""] ?? "USD";

    let first = toNumber(n1, k1);
    const second = n2 === undefined ? null : toNumber(n2, k2);
    // "$120-150k": the suffix on the second number applies to both.
    if (second !== null && k2 && !k1 && first < 1000 && second >= 1000) first *= 1000;
    // Skip things like "$5 off" or "$1" that are not pay.
    if (Math.max(first, second ?? 0) < 8) continue;

    const tail = line.slice((m.index ?? 0) + raw.length);
    const after = tail.match(PERIOD_AFTER);
    let period: PayPeriod | null = after ? periodFromWord(after[1] ?? after[2] ?? "") : null;
    if (!period) {
      for (const [re, p] of PERIOD_LINE) {
        if (re.test(context)) {
          period = p;
          break;
        }
      }
    }
    const inferred = period === null;
    const finalPeriod = period ?? guessPeriod(second ?? first);

    let min: number | null = first;
    let max: number | null = second ?? first;
    if (second === null) {
      if (lead && !from) min = null;
      else if (from && !lead) max = null;
    } else if (second < first) {
      min = second;
      max = first;
    }
    const factor = ANNUALIZE[finalPeriod];
    found.push({
      min,
      max,
      currency,
      period: finalPeriod,
      period_inferred: inferred,
      annual_min: min === null ? null : Math.round(min * factor),
      annual_max: max === null ? null : Math.round(max * factor),
      raw: raw.trim(),
    });
  }
  return found;
}

export function parseSalary(text: string): SalaryResult {
  const ranges: SalaryRange[] = [];
  const ignored: IgnoredLine[] = [];

  const lines = text
    .split(/\r?\n/)
    .flatMap((l) => l.split(/(?<=[.!?])\s+(?=[A-Z])/))
    .map((l) => l.replace(/^[\s*\-•#>]+/, "").trim())
    .filter(Boolean);

  for (const line of lines) {
    if (!/[$£€]|\b(?:USD|GBP|EUR|CAD)\b/i.test(line)) continue;
    // Judge each clause on its own so "$125-155k base, plus equity" keeps the
    // salary while "a $2,000 monthly stipend" is dropped.
    for (const clause of line.split(/,\s+|;|\s\+\s|\bplus\b|\bwith\b/i)) {
      if (!/[$£€]|\b(?:USD|GBP|EUR|CAD)\b/i.test(clause)) continue;
      const blocked = clause.match(NON_BASE_PAY);
      if (blocked && !/\b(salary|base pay|base salary|pay range|hourly rate)\b/i.test(clause)) {
        ignored.push({ line: clause.trim(), reason: `not base pay (${blocked[0].toLowerCase()})` });
        continue;
      }
      ranges.push(...parseClause(clause, line));
    }
  }
  return { ranges, primary: ranges[0] ?? null, ignored };
}
