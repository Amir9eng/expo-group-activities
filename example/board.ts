/** Positions go from 0 to 1, so a drawing looks the same on a small and a big phone. */
export type Point = [x: number, y: number];
export type Stroke = { id: string; color: string; points: Point[] };

export type Message =
  | { kind: 'draw'; id: string; color: string; from: number; points: Point[] } // new points, starting at index `from`
  | { kind: 'finger'; at: Point | null } // where someone's finger is now
  | { kind: 'board'; strokes: Stroke[] } // everything so far, for people who join late
  | { kind: 'clear' }
  | { kind: 'ping'; sentAt: number }
  | { kind: 'pong'; sentAt: number };

/** Adds points to a stroke. Works out the same whatever order two people's strokes arrive in. */
export function draw(
  strokes: Stroke[],
  { id, color, from, points }: Extract<Message, { kind: 'draw' }>
): Stroke[] {
  const old = strokes.find((s) => s.id === id);
  if (!old) return [...strokes, { id, color, points }];
  const next = { ...old, points: [...old.points.slice(0, from), ...points] };
  return strokes.map((s) => (s === old ? next : s));
}

/** Combines two boards. The longest version of each stroke wins, because strokes only grow. */
export function merge(mine: Stroke[], theirs: Stroke[]): Stroke[] {
  const all = new Map(mine.map((s) => [s.id, s]));
  for (const stroke of theirs) {
    if (stroke.points.length > (all.get(stroke.id)?.points.length ?? 0)) all.set(stroke.id, stroke);
  }
  return [...all.values()];
}

export function toPath({ points }: Stroke, size: number): string {
  const [first, ...rest] = points.map(
    ([x, y]) => `${(x * size).toFixed(1)} ${(y * size).toFixed(1)}`
  );
  return `M ${first} L ${rest.length ? rest.join(' L ') : first}`; // a single point still draws a dot
}
