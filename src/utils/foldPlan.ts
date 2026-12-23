/**
 * The paper fold of Collapse to marks, as numbers: where every piece of the page is at any moment
 * between the whole document and the collapsed one. Pure; `components/paperFold.ts` draws it.
 *
 * A view (before, after) is a list of the parts on screen. A part in both views is kept, and only
 * moves. Paper in one view only folds shut, or opens: at `e` its height is cos(e * 90°) of the whole.
 * The rows that stand in for it take the room it gives up, so what is below only ever moves one way.
 * Only the window's worth of either view is used: a stretch running past it is cut at its edge.
 */

export interface FoldPart {
  id: string;
  /** Its place in the document, for putting the parts of both views in one order. */
  order: number;
  top: number;
  height: number;
  /** Paper folds; pieces of the same sheet lying together fold as one. Without it, a row that fades. */
  paper?: string;
}

export interface FoldView<P extends FoldPart = FoldPart> {
  parts: P[];
  /** Whether the view holds this part at all, on screen or not. */
  has: (id: string) => boolean;
}

export interface FoldItem<P extends FoldPart = FoldPart> {
  parts: P[];
  kind: 'kept' | 'paper' | 'row';
  /** The stretch between two kept parts it is in; those fold one after another. */
  group: number;
  /** Its top on screen, in the view it comes from. */
  top: number;
  /** Before and after: the room it takes, and the gap above it. */
  height: [number, number];
  lead: [number, number];
  /** Whether it is on screen before, and after. */
  on: [boolean, boolean];
}

export interface FoldPlan<P extends FoldPart = FoldPart> {
  items: FoldItem<P>[];
  groups: { /** The view (0 before, 1 after) where its paper lies flat. */ flat: 0 | 1; moves: boolean }[];
  start: [number, number];
}

const SIDES = [0, 1] as const;

export function foldPlan<P extends FoldPart>(before: FoldView<P>, after: FoldView<P>, win: { top: number; bottom: number }): FoldPlan<P> {
  const views = [before, after];
  const seen = views.map((v) => new Map(v.parts.filter((p) => p.top < win.bottom && p.top + p.height > win.top).map((p) => [p.id, p])));
  const items: FoldItem<P>[] = [];
  const all = [...new Map([...seen[1], ...seen[0]]).values()].sort((a, b) => a.order - b.order);
  let group = 0;
  for (const p of all) {
    const at = seen.map((s) => s.get(p.id));
    if (before.has(p.id) && after.has(p.id)) {
      const h = (s: 0 | 1) => (at[s] ?? at[1 - s])!.height;
      items.push({ parts: [p], kind: 'kept', group: group++, top: 0, height: [h(0), h(1)], lead: [0, 0], on: [!!at[0], !!at[1]] });
      continue;
    }
    const side = at[0] ? 0 : 1;
    const top = p.paper ? Math.max(p.top, win.top) : p.top;
    const bottom = p.paper ? Math.min(p.top + p.height, win.bottom) : p.top + p.height;
    const last = items[items.length - 1];
    if (p.paper && last?.kind === 'paper' && last.parts[0].paper === p.paper && last.on[side]) {
      last.parts.push(p);
      last.height[side] = bottom - last.top;
      continue;
    }
    const height: [number, number] = [0, 0];
    height[side] = bottom - top;
    items.push({ parts: [p], kind: p.paper ? 'paper' : 'row', group, top, height, lead: [0, 0], on: [side === 0, side === 1] });
  }

  const groups: FoldPlan<P>['groups'] = Array.from({ length: group + 1 }, (_, g) => {
    const own = items.filter((i) => i.group === g);
    const paper = own.find((i) => i.kind === 'paper');
    const row = own.find((i) => i.kind === 'row');
    // Flat is the view with the paper; failing that, the one without the rows.
    return { flat: (paper ? paper.on[1] : row ? row.on[0] : false) ? 1 : 0, moves: false };
  });
  // Rows whose paper was never on screen: they are in place from the start, and only travel.
  const kept = items.filter((i) => i.kind === 'kept');
  groups.forEach(({ flat }, g) => {
    const own = items.filter((i) => i.group === g && i.kind !== 'kept');
    const together = (!g || kept[g - 1].on[flat]) && kept[g]?.on[flat];
    if (!together && !own.some((i) => i.kind === 'paper')) own.forEach((i) => (i.height[flat] = i.height[1 - flat]));
  });

  // The gaps on screen as they are.
  const topIn = (i: FoldItem<P>, s: 0 | 1) => seen[s].get(i.parts[0].id)!.top;
  for (const s of SIDES) {
    let edge = win.top;
    for (const i of items) {
      if (!i.on[s]) continue;
      const top = i.kind === 'kept' ? topIn(i, s) : i.top;
      i.lead[s] = Math.max(0, top - edge);
      edge = top + i.height[s];
    }
  }
  // What is off screen in one view queues up just past that edge, spaced as it will lie (but one sheet has no gaps).
  const start = SIDES.map((s) => {
    const first = items.findIndex((i) => i.on[s]);
    if (first < 0) return win.top;
    let edge: number | null = null;
    for (const [n, i] of items.entries()) {
      const { paper } = i.parts[0];
      if (i.on[s]) edge = (i.kind === 'kept' ? topIn(i, s) : i.top) + i.height[s];
      else if (i.height[s]) {
        i.lead[s] = Math.max(paper && paper === items[n - 1]?.parts[0].paper ? 0 : i.lead[1 - s], edge === null ? 0 : win.bottom - edge);
        if (edge !== null) edge = win.bottom;
      }
    }
    const f = items[first];
    const above = items.slice(0, first).reduce((n, i) => n + i.lead[s] + i.height[s], 0);
    return (f.kind === 'kept' ? topIn(f, s) : f.top) - f.lead[s] - above;
  }) as [number, number];

  groups.forEach((g, n) => {
    const own = items.filter((i) => i.group === n);
    const room = (s: 0 | 1) => own.reduce((sum, i) => sum + i.lead[s] + i.height[s], 0);
    g.moves = own.some((i) => i.kind === 'paper') || Math.abs(room(0) - room(1)) > 0.5 || (n === 0 && Math.abs(start[0] - start[1]) > 0.5);
  });
  return { items, groups, start };
}

/** Every item's top, and how flat (1) or shut (0) each group is, with group `g` at `u[g]`: 0 before, 1 after. */
export function foldAt(plan: FoldPlan, u: number[]): { y: number[]; flat: number[] } {
  const flat = plan.groups.map((g, n) => Math.cos(((g.flat ? 1 - u[n] : u[n]) * Math.PI) / 2));
  const mix = (g: number, [a, b]: [number, number]) => (plan.groups[g].flat ? a + (b - a) * flat[g] : b + (a - b) * flat[g]);
  let at = mix(0, plan.start);
  const y = plan.items.map((i) => {
    const top = at + mix(i.group, i.lead);
    at = top + mix(i.group, i.height);
    return top;
  });
  return { y, flat };
}
