/**
 * Tutorial cards as a deck: one in front, complete and playing its demo, the other two still and tucked
 * behind it. The arrows, a click on a card behind, a swipe or drag, and the left and right keys bring the
 * next or the previous one to the front. The maths are in `deck.ts`.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useTransform, type AnimationPlaybackControls, type MotionValue } from 'motion/react';
import { ChevronLeft, ChevronRight } from '../icons';
import { createWheelTurn } from '../swipeTurn';
import { cardAt, cardPose, nearestPos, releaseTarget, wrapOffset } from './deck';
import { Card, usePlayer, useReduced } from './HelpCards';
import { SCENES } from './scenes';

const Place: React.FC<{ index: number; count: number; name: string; pos: MotionValue<number>; front: boolean; onPick: () => void; children: React.ReactNode }> = ({ index, count, name, pos, front, onPick, children }) => {
  const pose = (v: number) => cardPose(wrapOffset(index, v, count), count);
  const transform = useTransform(pos, (v) => {
    const { x, scale, rotate } = pose(v);
    return `translateX(calc(${x} * var(--step))) scale(${scale}) rotate(${rotate}deg)`;
  });
  const zIndex = useTransform(pos, (v) => pose(v).zIndex);
  const shade = useTransform(pos, (v) => pose(v).shade);
  return (
    <motion.div
      className="hc-deck-card"
      role="group"
      aria-roledescription="card"
      aria-label={`${index + 1} of ${count}: ${name}`}
      aria-hidden={!front}
      data-front={front || undefined}
      style={{ transform, zIndex }}
      onClick={front ? undefined : onPick}
    >
      <div inert={!front}>{children}</div>
      <motion.i className="hc-deck-shade" style={{ opacity: shade }} />
    </motion.div>
  );
};

export const TutorialDeck: React.FC<{ ids: string[]; children?: React.ReactNode }> = ({ ids, children }) => {
  const still = useReduced();
  const [scenes] = useState(() => ids.flatMap((id) => SCENES.find((s) => s.id === id) ?? []));
  const count = scenes.length;
  const root = useRef<HTMLDivElement>(null);
  const { player, stageOf } = usePlayer(root, still, scenes);

  const pos = useMotionValue(0);
  const target = useRef(0);
  const running = useRef<AnimationPlaybackControls | null>(null);
  const [active, setActive] = useState(0);
  const [moving, setMoving] = useState(false);
  useEffect(() => pos.on('change', (v) => setActive(cardAt(v, count))), [pos, count]);
  useEffect(() => () => running.current?.stop(), []);
  // The card that leaves is put back as it goes under; the new one plays when it has settled.
  useLayoutEffect(() => player.current?.lead(stageOf(scenes[active].id), !moving), [active, moving, still]);

  const goTo = (to: number) => {
    target.current = to;
    running.current?.stop();
    // What is behind cannot hold the focus.
    if (root.current!.contains(document.activeElement)) root.current!.focus({ preventScroll: true });
    if (still || Math.abs(to - pos.get()) < 0.001) {
      pos.set(to);
      setMoving(false);
      return;
    }
    setMoving(true);
    running.current = animate(pos, to, { duration: 0.6, ease: [0.22, 1, 0.36, 1], onComplete: () => setMoving(false) });
  };
  const step = (by: 1 | -1) => goTo(Math.round(target.current) + by);

  // A sideways trackpad swipe moves one card.
  const latest = useRef(step);
  latest.current = step;
  useEffect(() => {
    const el = root.current!;
    const wheel = createWheelTurn((by) => latest.current(by), () => false);
    el.addEventListener('wheel', wheel.onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', wheel.onWheel);
      wheel.dispose();
    };
  }, []);

  // The deck follows a sideways drag; a mostly up-and-down one is left to scroll the page.
  const drag = useRef<{ id: number; x: number; y: number; from: number; on: boolean; samples: { t: number; p: number }[] } | null>(null);
  const dragged = useRef(false);
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    if (!d.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) drag.current = null;
      if (!drag.current || Math.abs(dx) < 6) return;
      d.on = true;
      d.from = pos.get();
      running.current?.stop();
      setMoving(true);
      root.current!.setPointerCapture(e.pointerId);
    }
    const p = d.from - dx / root.current!.querySelector<HTMLElement>('.hc-deck-card')!.offsetWidth;
    pos.set(p);
    const t = performance.now();
    d.samples.push({ t, p });
    while (d.samples.length > 2 && t - d.samples[0].t > 100) d.samples.shift();
  };
  const onPointerEnd = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    drag.current = null;
    if (!d.on) return;
    dragged.current = true;
    const [first, last] = [d.samples[0], d.samples[d.samples.length - 1]];
    const seconds = (last.t - first.t) / 1000;
    goTo(releaseTarget(Math.round(d.from), pos.get(), seconds > 0 ? (last.p - first.p) / seconds : 0));
  };

  return (
    <div className="hc hc-deck">
      <div
        ref={root}
        className="hc-deck-cards"
        tabIndex={0}
        role="region"
        aria-roledescription="carousel"
        aria-label="Tutorial cards. The left and right arrow keys move through them."
        onKeyDown={(e) => {
          if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
          e.preventDefault();
          step(e.key === 'ArrowRight' ? 1 : -1);
        }}
        onPointerDown={(e) => {
          dragged.current = false;
          if (e.button === 0) drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: 0, on: false, samples: [] };
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={(e) => {
          // The click that ends a drag is not a choice.
          if (dragged.current) e.stopPropagation();
          dragged.current = false;
        }}
      >
        {scenes.map((s, i) => (
          <Place key={s.id} index={i} count={count} name={s.name} pos={pos} front={i === active} onPick={() => goTo(nearestPos(i, Math.round(target.current), count))}>
            <Card
              key={String(still)}
              scene={s}
              still={still}
              onReplay={() => player.current?.play(stageOf(s.id))}
              onShow={(done) => player.current?.show(stageOf(s.id), done)}
            />
          </Place>
        ))}
      </div>
      <div className="hc-deck-nav">
        <span>
          <button type="button" className="icon-btn" aria-label="Previous tutorial" onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
          <span aria-live="polite">
            {active + 1} of {count}
          </span>
          <button type="button" className="icon-btn" aria-label="Next tutorial" onClick={() => step(1)}>
            <ChevronRight />
          </button>
        </span>
        {children}
      </div>
    </div>
  );
};
