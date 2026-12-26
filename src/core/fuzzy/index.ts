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

// Lower case with "/" separators, keeping every character at its index.
function fold(text: string): string {
  let lower = text.toLowerCase();
  // A few characters grow in lower case.
  if (lower.length !== text.length) {
    lower = Array.from({ length: text.length }, (_, at) => text[at]!.toLowerCase()[0]).join("");
  }
  return lower.includes("\\") ? lower.replaceAll("\\", "/") : lower;
}

function contains(query: string, text: string): boolean {
  let from = 0;
  for (let index = 0; index < query.length; index++) {
    from = text.indexOf(query[index]!, from) + 1;
    if (from === 0) return false;
  }
  return true;
}

function startsWord(text: string, at: number): boolean {
  if (at === 0 || /[/\\._ -]/.test(text[at - 1]!)) return true;
  return text[at] !== text[at]!.toLowerCase() && text[at - 1] === text[at - 1]!.toLowerCase();
}

// Reused between candidates: allocating them anew dominates the time of a long list.
let scores = new Int32Array(256);
let next = new Int32Array(256);
let from = new Int32Array(4096);

/** The best way to find the characters of `query` in `text` from `start` on, in order. */
function align(query: string, text: string, folded: string, start: number): Match {
  // Indexes below are relative to `start`. scores[at]: the best score with the latest query
  // character matched at `at`.
  const length = text.length - start;
  if (scores.length < length) {
    scores = new Int32Array(length);
    next = new Int32Array(length);
  }
  if (from.length < length * query.length) from = new Int32Array(length * query.length);
  const none = -1_000_000;
  for (let index = 0; index < query.length; index++) {
    let best = index === 0 ? 0 : none;
    let bestAt = -1;
    for (let at = 0; at < length; at++) {
      next[at] = none;
      if (folded[start + at] === query[index]) {
        const run = index > 0 && at > 0 ? scores[at - 1]! + 10 : none;
        const score = Math.max(run, best) + 1 + (startsWord(text, start + at) ? 8 : 0);
        next[at] = score;
        from[index * length + at] = run >= best ? at - 1 : bestAt;
      }
      if (index > 0 && scores[at]! > best) {
        best = scores[at]!;
        bestAt = at;
      }
    }
    [scores, next] = [next, scores];
  }

  let at = 0;
  for (let other = 1; other < length; other++) if (scores[other]! > scores[at]!) at = other;
  const score = scores[at]!;
  const positions: number[] = new Array(query.length);
  for (let index = query.length - 1; index >= 0; index--) {
    positions[index] = start + at;
    at = from[index * length + at]!;
  }
  return { score, positions };
}

export function match(query: string, text: string): Match | undefined {
  const wanted = fold(query.replace(/\s/g, ""));
  if (!wanted) return { score: 0, positions: [] };
  const folded = fold(text);
  // Most candidates do not contain the query, and this rejects them cheaply.
  if (!contains(wanted, folded)) return undefined;
  const start = folded.lastIndexOf("/") + 1;
  if (!contains(wanted, folded.slice(start))) return align(wanted, text, folded, 0);
  const name = align(wanted, text, folded, start);
  return { score: name.score + inName, positions: name.positions };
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
