/**
 * One book as a real box: a bound spine, two boards with the paper sunk between them, and its paper tabs
 * standing out of the top. It stands on the shelf, and the same box flies to the desk and opens there.
 */

import React, { memo, useMemo } from 'react';
import type { UserSettings } from '../../types';
import type { StoredDocumentMeta } from '../../utils/documentStorage';
import { clothVars, DEPTH, DocumentCover, fitLabel, fitSpineTitle, type Look } from './shelfLook';

const TYPE = '"Literata Variable", Georgia, serif';
const MAX_TABS = 5;

/** The colours of a book's tabs, joined: one per theme it is marked under, `paper` when it is marked under none. */
export function bookTabs(doc: StoredDocumentMeta, { activeThemes, terminologyColor }: Pick<UserSettings, 'activeThemes' | 'terminologyColor'>): string {
  const colors = activeThemes.filter((t) => doc.themeCounts?.[t.id] > 0).map((t) => t.color);
  if (doc.terminologyCount > 0) colors.push(terminologyColor);
  if (!colors.length && doc.annotationCount > 0) colors.push('paper');
  return colors.slice(0, MAX_TABS).join('|');
}

const Title: React.FC<{ className: string; fit: { size: number; lines: string[] } | null }> = ({ className, fit }) => (
  <b className={className} style={{ fontSize: fit?.size }}>
    {fit && (
      <span>
        {fit.lines.map((line, i) => (
          <React.Fragment key={i}>
            {i > 0 && <br />}
            {line}
          </React.Fragment>
        ))}
      </span>
    )}
  </b>
);

const Spine: React.FC<{ title: string; look: Look }> = ({ title, look }) => {
  const { kind, width: w, height: h, k } = look;
  const across = w - 14;
  const face = useMemo(() => {
    if (kind === 'leather') {
      const flat = fitLabel(title, across, h * 0.18 - 19, TYPE, 13 * k);
      return { flat: Boolean(flat), fit: flat ?? fitSpineTitle(title, across, h * 0.44 - 27, TYPE, 16 * k) };
    }
    if (kind === 'quarter') return { flat: false, fit: fitSpineTitle(title, w - 20, h * 0.6 - 22, TYPE, 16 * k) };
    return kind === 'cloth'
      ? { flat: false, fit: fitSpineTitle(title.toUpperCase(), across, h - 66, TYPE, 17 * k, 0.06) }
      : { flat: false, fit: fitSpineTitle(title, across, h - 74, TYPE, 20 * k) };
  }, [title, kind, w, h, k, across]);

  if (kind === 'leather') {
    const [bands, tools] = face.flat ? [[13, 31, 49, 67, 85], [42, 60, 78]] : [[13, 27, 71, 86], [80.5]];
    return (
      <>
        {bands.map((y) => (
          <i key={y} className="band" style={{ top: `${y}%` }} />
        ))}
        <Title className={`label ${face.flat ? 'flat' : 'tall'}`} fit={face.fit} />
        {tools.map((y) => (
          <i key={y} className="tool" style={{ top: `${y}%` }} />
        ))}
      </>
    );
  }
  if (kind === 'quarter') return <Title className="slip" fit={face.fit} />;
  return (
    <>
      <i className="rules" />
      <Title className={kind === 'cloth' ? 'foil' : 'print'} fit={face.fit} />
      <i className="rules low" />
    </>
  );
};

/** The left page of an open book: what it is. */
export const TitlePage: React.FC<{ doc: StoredDocumentMeta }> = ({ doc }) => (
  <div className="page left">
    <p className="tp">{doc.title}</p>
  </div>
);

export const Book = memo<{
  doc: StoredDocumentMeta;
  look: Look;
  tabs: string;
  /** With its pages and a printed cover, for the flight. */
  full?: boolean;
  bookRef?: React.Ref<HTMLDivElement>;
  coverRef?: React.Ref<HTMLDivElement>;
}>(function Book({ doc, look, tabs, full, bookRef, coverRef }) {
  const { width: w, height: h, kind } = look;
  return (
    <div
      ref={bookRef}
      className={`book ${kind}`}
      style={{ width: w, height: h, '--d': `${Math.round(h * DEPTH)}px`, '--u': h / 316, ...clothVars(look) } as React.CSSProperties}
    >
      <i className="back" />
      {full && (
        <div className="block">
          <div className="page right">
            <DocumentCover doc={doc} />
          </div>
        </div>
      )}
      <div className="cover" ref={coverRef}>
        <div className="outside">
          {full && (
            <span className="boards">
              <b>{doc.title}</b>
            </span>
          )}
        </div>
        {full && (
          <div className="inside">
            <TitlePage doc={doc} />
          </div>
        )}
      </div>
      <i className="top" />
      {tabs &&
        tabs.split('|').map((color, i) => (
          <i
            key={i}
            className="tab"
            data-paper={color === 'paper' || undefined}
            style={{ '--c': color, left: Math.round(w * (0.24 + ((i * 0.37 + look.h * 0.17) % 0.46))), transform: `translateZ(${-14 - i * 26}px)` } as React.CSSProperties}
          />
        ))}
      <i className="headband" />
      <div className="spine">
        <Spine title={doc.title} look={look} />
      </div>
    </div>
  );
});
