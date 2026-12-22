/**
 * My Margins Tracker in short, at the margin of the page: how many marks each theme holds. Pointing at a
 * theme brings its books forward on the shelf, choosing it keeps them there; the rest is a screen away.
 */

import React from 'react';
import type { UserSettings } from '../../types';
import type { StoredDocumentMeta } from '../../utils/documentStorage';
import { marksUnder, TERM } from '../../utils/library';
import { ThemeFlag } from '../ui/ThemeFlag';

/** Rows that fit beside the open page; the others are on the full tracker. */
const ROWS = 5;

export const MarginsTracker: React.FC<{
  docs: StoredDocumentMeta[];
  /** `docs` are one folder's, and so are the counts. */
  inFolder: boolean;
  settings: UserSettings;
  chosen: string | null;
  onChoose: (theme: string | null) => void;
  onPoint: (theme: string | null) => void;
  onTrace: () => void;
  onOpenTracker: () => void;
}> = ({ docs, inFolder, settings, chosen, onChoose, onPoint, onTrace, onOpenTracker }) => {
  const total = (id: string) => docs.reduce((sum, d) => sum + marksUnder(d, id), 0);
  const themes = settings.activeThemes.map((t, i) => ({ id: t.id, name: t.name, color: t.color, cut: i as number | 'term', marks: total(t.id) }));
  // More themes than rows: the ones in use come first, each still in its own place among them.
  const rows = themes.length > ROWS ? [...themes].sort((a, b) => Number(b.marks > 0) - Number(a.marks > 0)).slice(0, ROWS) : themes;
  const more = themes.length - rows.length;
  rows.push({ id: TERM, name: 'Terminologies', color: settings.terminologyColor, cut: 'term', marks: total(TERM) });

  return (
    <aside className="margins" aria-labelledby="margins-title">
      <h2 id="margins-title" className="title-hand">
        {inFolder ? 'Margins in this folder' : 'My Margins Tracker'}
      </h2>
      <ul onPointerLeave={() => onPoint(null)}>
        {rows.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              aria-pressed={chosen === t.id}
              title={chosen === t.id ? 'Put its books back in line' : `Bring forward the books marked under ${t.name}`}
              onPointerEnter={() => onPoint(t.id)}
              onClick={() => onChoose(chosen === t.id ? null : t.id)}
            >
              <ThemeFlag color={t.color} cut={t.cut} />
              <span>{t.name}</span>
              <b>{t.marks.toLocaleString()}</b>
            </button>
          </li>
        ))}
      </ul>
      <div className="margins-links">
        <button type="button" className="link" title="Follow an image or idea across every document" onClick={onTrace}>
          Trace a motif
        </button>
        <button type="button" className="link" onClick={onOpenTracker}>
          {more > 0 ? `All ${themes.length} themes` : 'Open the tracker'}
        </button>
      </div>
    </aside>
  );
};
