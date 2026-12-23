/**
 * The keys the app answers to (pdf/workspaceKeys.ts, FocusMode, FindBar, useReaderCollapse), as a
 * list you can search by what you want to do or by the key itself. Pure, tested.
 */
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
/** How this computer writes Cmd or Ctrl in front of a letter. */
export const MOD = isMac ? '⌘' : 'Ctrl+';
export const REDO = isMac ? '⇧⌘Z' : 'Ctrl+Shift+Z';

export interface Shortcut {
  /** Keycaps in order; 'to' between two is a range, 'or' a choice. */
  keys: string[];
  does: string;
  /** Other words someone may look for it by. */
  also?: string;
}
export const SHORTCUT_GROUPS: { title: string; rows: Shortcut[] }[] = [
  {
    title: 'Mark',
    rows: [
      { keys: ['H'], does: 'Highlight the words you drag across', also: 'colour color' },
      { keys: ['U'], does: 'Underline the words you drag across' },
      { keys: ['S'], does: 'Strike out the words you drag across', also: 'cross strikethrough strikeout' },
      { keys: ['A'], does: 'Area highlight: a box over a figure or a scan (PDF)', also: 'picture table image' },
      { keys: ['P'], does: 'Pen: draw freehand (PDF)', also: 'ink' },
      { keys: ['N'], does: 'Sticky note: click where it goes, then write (PDF)', also: 'comment' },
      { keys: ['1', 'to', '9'], does: 'File new marks under that theme; on a selected mark, turn the theme on or off', also: 'tag colour color' },
      { keys: ['V'], does: 'Select a mark to change it (PDF)', also: 'pick arrow' },
      { keys: ['E'], does: 'Erase a mark with a click (PDF)', also: 'remove eraser' },
      { keys: ['Delete'], does: 'Remove the selected mark', also: 'erase backspace' }
    ]
  },
  {
    title: 'Read and find',
    rows: [
      { keys: ['←', '→'], does: 'Turn the pages in the 2-page view', also: 'left right arrow next previous' },
      { keys: ['Page Up', 'Page Down'], does: 'Turn the pages in the 2-page view', also: 'next previous' },
      { keys: [`${MOD}F`], does: 'Find words in the open document and step through them', also: 'search' },
      { keys: [`${MOD}G`], does: 'Next match, while Find is open', also: 'search again' },
      { keys: isMac ? ['⇧⌘G'] : ['Ctrl+Shift+G'], does: 'Previous match, while Find is open', also: 'search back' },
      { keys: ['/'], does: 'Filter your books by title on My Readings', also: 'slash library find search' },
      { keys: ['C'], does: 'Collapse to marks: only what you marked stays', also: 'fold hide' },
      { keys: ['F'], does: 'Focus mode: everything but the page steps back', also: 'full screen distraction' },
      { keys: ['T'], does: 'In focus mode, bring the tools in or put them away', also: 'toolbar palette' }
    ]
  },
  {
    title: 'Write and undo',
    rows: [
      { keys: ['Enter'], does: 'Save the note you are writing', also: 'return' },
      { keys: ['Shift', 'Enter'], does: 'Start a new line in a note', also: 'return' },
      { keys: [`${MOD}Z`], does: 'Undo the last change', also: 'back' },
      { keys: isMac ? [REDO] : [REDO, 'or', 'Ctrl+Y'], does: 'Redo it' },
      { keys: ['Esc'], does: 'Put the tool down and close an open menu', also: 'escape cancel' }
    ]
  }
];

/** One character looks for that key; anything longer looks through names, keys and other words for the same thing. */
export function matchesShortcut({ keys, does, also = '' }: Shortcut, query: string): boolean {
  const s = query.trim().toLowerCase();
  if (!s) return true;
  if (s.length === 1) {
    if (keys[1] === 'to') return s >= keys[0] && s <= keys[2];
    return keys.some((k) => k.toLowerCase() === s);
  }
  return `${does} ${also} ${keys.join(' ')} ${keys.join('+')}`.toLowerCase().includes(s);
}
export const findShortcuts = (query: string) =>
  SHORTCUT_GROUPS.map((g) => ({ ...g, rows: g.rows.filter((r) => matchesShortcut(r, query)) })).filter((g) => g.rows.length);
