/**
 * Settings: which version of each sound plays, with a short try, and whether turning pages makes a sound.
 * Everything goes through the engine, which App saves from.
 */

import React, { useEffect } from 'react';
import { ChevronDown, Play, Stop } from '../icons';
import { SOUNDS } from '../../audio/catalog';
import { readingAudio } from '../../audio/engine';
import { useReadingAudio } from '../../audio/useReadingAudio';
import type { VariantKind } from '../../types';

export const SettingsSound: React.FC = () => {
  const { pageTurnSound, soundVariants, preview, failed } = useReadingAudio();
  // A try does not go on after its screen.
  useEffect(() => () => void (readingAudio.getState().preview && readingAudio.stop()), []);
  return (
    <section id="settings-sound-section" aria-labelledby="sound-heading" className="set-section">
      <h2 id="sound-heading" className="title-hand">
        Sound
      </h2>
      <p className="set-note mb-3">Background sound starts only when you play it, from the speaker button above an open book. Here you choose how each one sounds.</p>
      <div className="set-row">
        <div>
          <h3>Page turn sound</h3>
          <small>When a page turns in the 2-page view</small>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={pageTurnSound}
          aria-label="Page turn sound"
          onClick={() => readingAudio.setPageTurnSound(!pageTurnSound)}
          className="switch"
        />
      </div>
      {SOUNDS.map(({ kind, name, variants }) => {
        const id = soundVariants[kind as VariantKind] ?? variants[0].id;
        const trying = preview?.kind === kind;
        return (
          <div key={kind} className="set-row">
            <div>
              <h3>{name}</h3>
              <small role="status" className="text-[var(--danger)]!">
                {failed?.kind === kind && 'This sound did not load. Try it again.'}
              </small>
            </div>
            {variants.length > 1 ? (
              <span className="pick">
                <select aria-label={`${name} version`} value={id} onChange={(e) => readingAudio.setVariant(kind, e.target.value)}>
                  {variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </span>
            ) : (
              <span className="sound-only">{variants[0].name}</span>
            )}
            <button
              type="button"
              className="btn small w-[72px]"
              aria-pressed={trying}
              aria-label={trying ? `Stop ${name}` : `Try ${name}`}
              onClick={() => (trying ? readingAudio.stop() : readingAudio.preview(kind, id))}
            >
              {trying ? <Stop weight="fill" /> : <Play />}
              {trying ? 'Stop' : 'Try'}
            </button>
          </div>
        );
      })}
    </section>
  );
};
