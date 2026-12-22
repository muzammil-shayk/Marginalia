/**
 * The reader's background sound: a speaker button in the bar and its panel. Each sound is one row that
 * plays it, or stops it while it plays; the volume is under them. Versions are chosen in Settings.
 */

import React from 'react';
import { Loader2, Play, Sound, SoundOff, Stop } from './icons';
import { BarPanel } from './ReadingBar';
import { SOUNDS } from '../audio/catalog';
import { readingAudio } from '../audio/engine';
import { volumeOf } from '../audio/settings';
import { useReadingAudio } from '../audio/useReadingAudio';
import type { AmbientSound } from '../types';

const BACKGROUNDS = SOUNDS.filter((s) => s.kind !== 'pageTurn') as { kind: AmbientSound; name: string }[];
const nameOf = (kind: AmbientSound) => BACKGROUNDS.find((s) => s.kind === kind)!.name;
/** Keys that move the slider would also turn the book's pages. */
const SLIDER_KEYS = /^(Arrow|Page|Home|End)/;

export const SoundControl: React.FC = () => {
  const { playing, loading, failed, ambience, mode } = useReadingAudio();
  const broken = failed && failed.kind !== 'pageTurn' ? failed.kind : null;
  const volume = Math.round(volumeOf(ambience, mode) * 100);
  const now = loading ? `${nameOf(loading)} is loading` : broken ? `${nameOf(broken)} did not load` : playing ? `${nameOf(playing)} is playing` : '';
  return (
    <BarPanel
      label={now ? `Sound: ${now}` : 'Sound'}
      tip={now || 'Background sound'}
      panelLabel="Background sound"
      width={268}
      className="icon-btn"
      button={loading ? <Loader2 className="motion-safe:animate-spin" /> : playing ? <Sound weight="fill" /> : <SoundOff />}
    >
      {() => (
        <>
          <div className="pop-head">Background sound</div>
          {BACKGROUNDS.map(({ kind, name }) => {
            const on = playing === kind;
            const waits = loading === kind;
            const Icon = waits ? Loader2 : on ? Stop : Play;
            const word = waits ? 'Loading…' : on ? 'Playing' : broken === kind ? 'Did not load' : ambience[mode]?.kind === kind ? 'Last played' : '';
            return (
              <button
                key={kind}
                type="button"
                className="pop-row"
                aria-pressed={on}
                aria-busy={waits || undefined}
                onClick={() => (on || waits ? readingAudio.stop() : readingAudio.start(kind))}
              >
                <Icon aria-hidden weight={on ? 'fill' : 'regular'} className={waits ? 'motion-safe:animate-spin' : undefined} />
                <span>{name}</span>
                {word && <small className={broken === kind && !waits ? 'text-[var(--danger)]!' : undefined}>{word}</small>}
              </button>
            );
          })}
          <hr />
          <label className="sound-volume">
            Volume
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              aria-valuetext={`${volume}%`}
              onChange={(e) => readingAudio.setVolume(Number(e.target.value) / 100)}
              onKeyDown={(e) => SLIDER_KEYS.test(e.key) && e.stopPropagation()}
            />
            <output>{volume}%</output>
          </label>
          <p className="pop-note">{broken ? 'Press the sound again to retry.' : 'Focus mode keeps its own sound.'}</p>
          <span role="status" className="sr-only">
            {now}
          </span>
        </>
      )}
    </BarPanel>
  );
};
