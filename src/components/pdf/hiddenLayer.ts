/**
 * Takes the words under a black-out out of a page's text layer for the reader: not read by screen
 * readers, not copied, not found. They are wrapped, not removed, so the letters keep their places
 * for selecting and marking, and removing the black-out brings them back.
 */

import { HIDDEN_TAG, piecesText, readPieces } from '../findHighlight';
import type { TextRange } from './hiddenText';

/** Wraps the ranges of the layer's text and nothing else. `text` is what they index: a layer that reads differently is wrapped whole. */
export function hideWords(layer: Element, text: string, ranges: readonly TextRange[]): void {
  for (const el of layer.querySelectorAll(HIDDEN_TAG)) {
    const parent = el.parentNode!;
    el.replaceWith(...el.childNodes);
    parent.normalize();
  }
  if (!ranges.length) return;
  const pieces = readPieces(layer);
  const seen = piecesText(pieces);
  const wrap: readonly TextRange[] = seen === text ? ranges : [[0, seen.length]];
  let at = 0;
  for (const { node, length } of pieces) {
    const from = at;
    at += length;
    if (!node) continue;
    // Last first: splitting a node leaves the places before the split as they were.
    for (const [a, b] of [...wrap].reverse()) {
      const start = Math.max(0, a - from);
      const end = Math.min(length, b - from);
      if (start >= end) continue;
      const word = start ? node.splitText(start) : node;
      if (end - start < word.data.length) word.splitText(end - start);
      const cover = layer.ownerDocument.createElement(HIDDEN_TAG);
      cover.setAttribute('aria-hidden', 'true');
      word.replaceWith(cover);
      cover.append(word);
    }
  }
}
