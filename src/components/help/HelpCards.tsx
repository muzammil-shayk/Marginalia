/**
 * Help: one live demo per feature, with an index beside them and the shortcut list below.
 * Mount `<HelpCards />` under the page's own heading; it follows the app's theme. With `ids` it is
 * only those cards, without the index and the shortcuts (HomeTutorials.tsx).
 * The demos are in `scenes/`; how they are played is in `stage.ts`.
 */
import React, { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Redo2 } from '../icons';
import { Ptr } from './parts';
import { createPlayer, type Scene } from './stage';
import { SCENES } from './scenes';
import { Shortcuts } from './Shortcuts';
import './help.css';

const REDUCED = '(prefers-reduced-motion: reduce)';
const onReduced = (cb: () => void) => {
  const m = window.matchMedia(REDUCED);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};
const useReduced = () => useSyncExternalStore(onReduced, () => window.matchMedia(REDUCED).matches);

/** A scene's markup, drawn once: from then on the scene moves it itself. */
const Stage = memo<{ scene: Scene }>(({ scene: { id, alt, height, View } }) => (
  <div className="hc-stage" data-scene={id} role="img" aria-label={alt} style={{ height }}>
    <div className="hc-scene" inert>
      <View />
      <Ptr />
    </div>
  </div>
));

/** Reduced motion: the picture before and the picture after, in place of the demo. */
const BeforeAfter: React.FC<{ name: string; onShow: (done: boolean) => void }> = ({ name, onShow }) => {
  const [done, setDone] = useState(true);
  const pick = (v: boolean) => {
    setDone(v);
    onShow(v);
  };
  return (
    <div
      className="hc-seg"
      role="radiogroup"
      aria-label={`${name}: show`}
      onKeyDown={(e) => {
        if (!e.key.startsWith('Arrow')) return;
        e.preventDefault();
        pick(!done);
        e.currentTarget.querySelector<HTMLElement>(`[data-done="${!done}"]`)?.focus();
      }}
    >
      {[false, true].map((v) => (
        <button key={String(v)} type="button" role="radio" data-done={v} aria-checked={done === v} tabIndex={done === v ? 0 : -1} onClick={() => pick(v)}>
          {v ? 'After' : 'Before'}
        </button>
      ))}
    </div>
  );
};

const scrollTo = (id: string) =>
  document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia(REDUCED).matches ? 'auto' : 'smooth', block: 'start' });

const Cards: React.FC<{ still: boolean; scenes: Scene[] }> = ({ still, scenes }) => {
  const root = useRef<HTMLDivElement>(null);
  const player = useRef<ReturnType<typeof createPlayer> | null>(null);
  // Before paint: every scene is put in its first picture, so nothing shows half set.
  useLayoutEffect(() => {
    const p = createPlayer(still);
    player.current = p;
    for (const scene of scenes) p.add(root.current!.querySelector<HTMLElement>(`[data-scene="${scene.id}"]`)!, scene);
    return () => p.stop();
  }, [still, scenes]);
  useEffect(() => {
    void document.fonts.ready.then(() => player.current?.refit());
  }, []);
  const stageOf = (id: string) => root.current!.querySelector(`[data-scene="${id}"]`)!;
  return (
    <div ref={root}>
      {scenes.map((s) => (
        <section key={s.id} id={`help-${s.id}`} className="hc-card" aria-labelledby={`help-${s.id}-title`}>
          <h3 id={`help-${s.id}-title`} className="title-hand">
            {s.name}
          </h3>
          <p className="hc-what">{s.what}</p>
          <Stage scene={s} />
          <div className="hc-foot">
            <p>{s.how}</p>
            {still ? (
              <BeforeAfter name={s.name} onShow={(done) => player.current?.show(stageOf(s.id), done)} />
            ) : (
              <button type="button" className="hc-replay" aria-label={`Replay ${s.name}`} onClick={() => player.current?.play(stageOf(s.id))}>
                <Redo2 aria-hidden />
                Replay
              </button>
            )}
          </div>
          {s.more && (
            <details className="hc-more">
              <summary>More about this</summary>
              <ul>
                {s.more.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </details>
          )}
        </section>
      ))}
    </div>
  );
};

export const HelpCards: React.FC<{ ids?: string[] }> = ({ ids }) => {
  const still = useReduced();
  const [few] = useState(() => ids?.flatMap((id) => SCENES.find((s) => s.id === id) ?? []));
  if (few)
    return (
      <div className="hc hc-few">
        <Cards key={String(still)} still={still} scenes={few} />
      </div>
    );
  return (
    <div className="hc">
      <nav className="hc-index" aria-label="Help topics">
        {/* First, so it is in sight however short the window is. */}
        <button type="button" onClick={() => scrollTo('help-shortcuts')}>
          Keyboard shortcuts
        </button>
        <hr />
        {SCENES.map((s) => (
          <button key={s.id} type="button" onClick={() => scrollTo(`help-${s.id}`)}>
            {s.name}
          </button>
        ))}
      </nav>
      <div className="hc-main">
        <Cards key={String(still)} still={still} scenes={SCENES} />
        <Shortcuts />
      </div>
    </div>
  );
};
