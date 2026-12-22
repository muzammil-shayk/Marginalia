/** The cards, in the order they are read. */
import type { Scene } from '../stage';
import { blackout } from './blackout';
import { board } from './board';
import { collapse } from './collapse';
import { edits } from './edits';
import { exports_ } from './exports';
import { find } from './find';
import { focus } from './focus';
import { marks } from './gather';
import { handwriting } from './handwriting';
import { highlight } from './highlight';
import { links } from './links';
import { notes } from './notes';
import { packs } from './packs';
import { pages } from './pages';
import { poetry } from './poetry';
import { scans } from './scans';
import { selection } from './selection';
import { shapes } from './shapes';
import { shelf } from './shelf';
import { themes } from './themes';
import { undo } from './undo';

export const SCENES: Scene[] = [highlight, edits, selection, themes, scans, handwriting, shapes, notes, blackout, undo, collapse, links, board, shelf, pages, focus, poetry, find, marks, exports_, packs];
