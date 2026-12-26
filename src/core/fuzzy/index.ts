export interface Match {
  score: number;
  // Indexes of the matched characters in the text.
  positions: number[];
}

export interface Ranked<T> {
  item: T;
  positions: number[];
}

export interface Segment {
  text: string;
  hit: boolean;
}

// Outweighs any score inside the folders, so a hit in the file name always ranks first.
const inName = 100_000;

const simplify = (text: string) => text.toLowerCase().replaceAll("\\", "/");

function startsWord(text: string, at: number): boolean {
  if (at === 0 || /[/\\._ -]/.test(text[at - 1]!)) return true;
  return text[at] !== text[at]!.toLowerCase() && text[at - 1] === text[at - 1]!.toLowerCase();
}

/** The best way to find the characters of `query` in `text`, in order. */
function align(query: string, text: string): Match | undefined {
  const folded = Array.from({ length: text.length }, (_, at) => simplify(text[at]!)[0]);
  // Most candidates do not contain the query, and this rejects them cheaply.
  let found = 0;
  for (const char of folded) if (char === query[found]) found++;
  if (found < query.length) return undefined;

  // scores[at]: the best score with the latest query character matched at `at`.
  let scores: number[] = [];
  const from: number[][] = [];
  for (let index = 0; index < query.length; index++) {
    const next: number[] = new Array(text.length).fill(-Infinity);
    const back: number[] = [];
    let best = index === 0 ? 0 : -Infinity;
    let bestAt = -1;
    for (let at = 0; at < text.length; at++) {
      if (folded[at] === query[index]) {
        const run = index > 0 && at > 0 ? scores[at - 1]! + 5 : -Infinity;
        const score = Math.max(run, best) + 1 + (startsWord(text, at) ? 8 : 0);
        next[at] = score;
        back[at] = run >= best ? at - 1 : bestAt;
      }
      if (index > 0 && scores[at]! > best) {
        best = scores[at]!;
        bestAt = at;
      }
    }
    scores = next;
    from.push(back);
  }

  const score = scores.reduce((a, b) => Math.max(a, b), -Infinity);
  let at = scores.indexOf(score);
  const positions: number[] = [];
  for (let index = query.length - 1; index >= 0; index--) {
    positions[index] = at;
    at = from[index]![at]!;
  }
  return { score, positions };
}

export function match(query: string, text: string): Match | undefined {
  const wanted = simplify(query.replace(/\s/g, ""));
  if (!wanted) return { score: 0, positions: [] };
  const start = Math.max(text.lastIndexOf("/"), text.lastIndexOf("\\")) + 1;
  const name = align(wanted, text.slice(start));
  if (!name) return align(wanted, text);
  return { score: name.score + inName, positions: name.positions.map((at) => at + start) };
}

/** Matching items, the best first. An empty query keeps them all in their order. */
export function rank<T>(
  query: string,
  items: T[],
  textOf: (item: T) => string,
  limit: number,
): Ranked<T>[] {
  if (!query.trim()) return items.slice(0, limit).map((item) => ({ item, positions: [] }));
  return items
    .flatMap((item) => {
      const text = textOf(item);
      const found = match(query, text);
      return found ? [{ item, length: text.length, ...found }] : [];
    })
    .sort((a, b) => b.score - a.score || a.length - b.length)
    .slice(0, limit)
    .map(({ item, positions }) => ({ item, positions }));
}

/** Cuts `text` between `start` and `end` into matched and unmatched pieces. */
export function segments(
  text: string,
  positions: number[],
  start = 0,
  end = text.length,
): Segment[] {
  const hits = new Set(positions);
  const pieces: Segment[] = [];
  for (let at = start; at < end; at++) {
    const hit = hits.has(at);
    const last = pieces.at(-1);
    if (last && last.hit === hit) last.text += text[at];
    else pieces.push({ text: text[at]!, hit });
  }
  return pieces;
}
