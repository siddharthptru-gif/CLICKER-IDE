/** Lightweight subsequence fuzzy scorer (higher = better; -Infinity = no match). */
export function fuzzyScore(query: string, target: string): number {
  if (!query) return 0;
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  let qi = 0;
  let score = 0;
  let streak = 0;
  let lastMatch = -1;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      streak++;
      score += 1 + streak; // reward consecutive matches
      if (lastMatch === -1 && ti === 0) score += 4; // prefix bonus
      if (ti > 0 && /[\s/\\._-]/.test(t[ti - 1])) score += 3; // word-boundary bonus
      lastMatch = ti;
      qi++;
    } else {
      streak = 0;
    }
  }
  if (qi < q.length) return -Infinity;
  // Prefer shorter targets when scores tie.
  return score - t.length * 0.05;
}

export interface Ranked<T> {
  item: T;
  score: number;
}

export function rank<T>(query: string, items: T[], key: (i: T) => string): Ranked<T>[] {
  return items
    .map((item) => ({ item, score: fuzzyScore(query, key(item)) }))
    .filter((r) => r.score > -Infinity)
    .sort((a, b) => b.score - a.score);
}
