/**
 * The deck of tutorial cards on My Collections (TutorialDeck.tsx): one card in front, the one before and
 * the one after it tucked behind on either side.
 *
 * The deck has one continuous position, `pos` (a card index, fractional mid-swipe), and every card's pose
 * is a function of how far it sits from it. Dragging moves `pos` with the finger, so the card coming in
 * and the card going out move together, and letting go eases `pos` to a whole card. The deck loops: a card
 * that leaves on one side passes behind the front one and comes up on the other.
 */

/** A card's distance from the deck's position, wrapped so the deck loops: within (-n/2, n/2]. */
export function wrapOffset(index: number, pos: number, count: number): number {
  let d = (index - pos) % count;
  if (d > count / 2) d -= count;
  if (d <= -count / 2) d += count;
  return d;
}

/** The card a position shows (the whole card nearest to it), as an index into the deck. */
export const cardAt = (pos: number, count: number) => ((Math.round(pos) % count) + count) % count;

/** The nearest position showing card `index`, so going there takes the short way round. */
export const nearestPos = (index: number, pos: number, count: number) => pos + wrapOffset(index, pos, count);

/**
 * The pose of a card `d` cards from the front (negative to the left). `x` is in steps, a step being how far
 * a side card peeks out; `shade` how much it is shaded behind the front one.
 */
export function cardPose(d: number, count: number) {
  const a = Math.abs(d);
  const near = Math.min(a, 1);
  /** Past its side it goes in behind the front card, to come out on the other. */
  const tuck = a > 1 ? (a - 1) / (count / 2 - 1) : 0;
  const x = Math.sign(d) * near * (1 - tuck);
  return { x, scale: 1 - near * 0.12 - tuck * 0.04, rotate: x * 3, shade: near * 0.28 + tuck * 0.12, zIndex: Math.round(100 - a * 10) };
}

/** A drag shorter than this (in card widths) goes back, unless it was a quick flick. */
const SWIPE_COMMIT = 0.18;
/** A flick faster than this (card widths per second) moves one card, however short it was. */
const FLICK_SPEED = 0.6;

/**
 * Where a drag lands. `start` is the whole card it began on, `pos` where it was let go, and `velocity` how
 * fast `pos` was moving (cards per second, positive towards later cards).
 */
export function releaseTarget(start: number, pos: number, velocity: number): number {
  const moved = pos - start;
  const whole = Math.trunc(moved);
  const rest = moved - whole;
  // Thrown: on to the next whole card in the direction of the throw.
  if (Math.abs(velocity) >= FLICK_SPEED && Math.sign(velocity) === Math.sign(moved || velocity))
    return start + whole + Math.sign(velocity) * (rest === 0 && whole !== 0 ? 0 : 1);
  return start + whole + (Math.abs(rest) >= SWIPE_COMMIT ? Math.sign(rest) : 0);
}
