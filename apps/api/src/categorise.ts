export interface CategoryRule {
  userId: string | null;
  pattern: string;
  categoryId: number;
  priority: number;
}

export interface Fallbacks {
  /** For credits no rule matched: payments, refunds, rebates. */
  credits: number;
  /** For spending no rule matched. */
  other: number;
}

/** User rules first, then higher priority, then longer (more specific) patterns. */
export function orderRules(rules: CategoryRule[]): CategoryRule[] {
  return [...rules].sort(
    (a, b) =>
      Number(b.userId !== null) - Number(a.userId !== null) ||
      b.priority - a.priority ||
      b.pattern.length - a.pattern.length,
  );
}

/** Picks a category for one transaction. Expects rules already ordered by orderRules. */
export function categorise(
  description: string,
  amountMinor: number,
  orderedRules: CategoryRule[],
  fallbacks: Fallbacks,
): number {
  const text = description.toUpperCase();
  const rule = orderedRules.find((r) => text.includes(r.pattern.toUpperCase()));
  if (rule) return rule.categoryId;
  return amountMinor < 0 ? fallbacks.credits : fallbacks.other;
}
