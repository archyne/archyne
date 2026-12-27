/** The names nearest to one that was not found, for a "did you mean". */

/** How many keystrokes apart two words are, a swapped pair counting as one. */
export function typos(a: string, b: string): number {
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    rows.push([i]);
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let best = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + (same ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, rows[i - 2][j - 2] + 1);
      }
      rows[i].push(best);
    }
  }
  return rows[a.length][b.length];
}

/** Whether `name` has every letter of `word` in order: a letter was left out. */
function leftOut(word: string, name: string): boolean {
  let at = 0;
  for (const ch of name) if (ch === word[at]) at++;
  return at === word.length;
}

/**
 * Up to `limit` of `names`, the likeliest first: those a slip or two away — a letter left
 * out before a letter wrong, `user` before `usb` for `usr` — then
 * those that hold the word whole. A short word is allowed fewer slips, or any
 * other short word would do.
 */
export function nearest(word: string, names: Iterable<string>, limit = 3): string[] {
  const slips = word.length < 3 ? 0 : word.length < 6 ? 1 : 2;
  const scored: [number, string][] = [];
  for (const name of names) {
    if (Math.abs(name.length - word.length) <= slips) {
      const n = typos(word, name);
      if (n <= slips) {
        scored.push([n - (n > 0 && leftOut(word, name) ? 0.5 : 0), name]);
        continue;
      }
    }
    if (word.length >= 3 && name.includes(word)) scored.push([3 + name.length / 100, name]);
  }
  return scored
    .sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]))
    .slice(0, limit)
    .map(([, name]) => name);
}
