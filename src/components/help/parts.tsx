/** Pieces of the app's own look that several scenes are drawn with. Static: a scene's `set` and `play` move them. */
import React from 'react';
import {
  AreaSelect,
  ArrowUpRight,
  Braces,
  Circle,
  Eraser,
  EyeOff,
  Highlighter,
  Minus,
  MousePointer2,
  Plus,
  Quote,
  PenArrow,
  PenLine,
  Square,
  StickyNote,
  Strikethrough,
  Tag,
  Type,
  Underline
} from '../icons';

/** The three themes the app starts with, then the one the Themes card makes, and the terminology colour. */
export const THEMES = {
  key: { name: 'Key Concepts', color: '#52796f', cut: '0' },
  ask: { name: 'Questions', color: '#5e60ce', cut: '1' },
  like: { name: 'Metaphors', color: '#d97706', cut: '2' },
  new: { name: 'Solitude', color: '#7209b7', cut: '3' },
  term: { name: 'Terminology', color: '#0ea5e9', cut: 'term' }
} as const;
export type ThemeId = keyof typeof THEMES;

export const hue = (t: ThemeId) => ({ '--c': THEMES[t].color }) as React.CSSProperties;
export const vars = (v: Record<string, string | number>) => v as React.CSSProperties;

export const Flag: React.FC<{ t: ThemeId }> = ({ t }) => <span className="hc-flag" data-cut={THEMES[t].cut} style={hue(t)} />;

/** A theme's paper tab, standing out past the edge of its page. */
export const Tab: React.FC<{ t: ThemeId; out?: number }> = ({ t, out = 24 }) => (
  <span className="hc-tab" data-cut={THEMES[t].cut} style={{ ...hue(t), ...vars({ '--out': `${out}px` }) }}>
    <i />
  </span>
);

const TOOL_ICONS = {
  select: MousePointer2,
  highlight: Highlighter,
  area: AreaSelect,
  underline: Underline,
  strikeout: Strikethrough,
  terminology: Tag,
  ink: PenLine,
  inkArrow: PenArrow,
  mask: EyeOff,
  rect: Square,
  ellipse: Circle,
  arrow: ArrowUpRight,
  line: Minus,
  bracket: Braces,
  note: StickyNote,
  text: Type,
  erase: Eraser
} as const;
export type ToolId = keyof typeof TOOL_ICONS;
export const ToolIcon: React.FC<{ id: ToolId }> = ({ id }) => {
  const Icon = TOOL_ICONS[id];
  return <Icon />;
};
/** Drawn with strokes alone, so the tool in hand thickens instead of filling in. */
const LINE_ICONS = new Set<ToolId>(['underline', 'strikeout', 'rect', 'ellipse', 'arrow', 'inkArrow', 'line', 'bracket', 'text', 'area']);
const Tool: React.FC<{ id: ToolId }> = ({ id }) => {
  const Icon = TOOL_ICONS[id];
  return (
    <span className="hc-tool" data-tool={id}>
      <Icon />
      <Icon weight={LINE_ICONS.has(id) ? 'bold' : 'fill'} />
    </span>
  );
};

/** The toolbar, with only the tools the card is about. */
export const Bar: React.FC<{ tools: ToolId[]; children?: React.ReactNode }> = ({ tools, children }) => (
  <div className="hc-bar">
    {tools.map((id) => (
      <Tool key={id} id={id} />
    ))}
    {children}
  </div>
);
export const Sep = () => <span className="hc-sep" />;
export const Key: React.FC<{ k: string; name?: string }> = ({ k, name }) => (
  <kbd className="hc-key" data-key={name ?? k}>
    {k}
  </kbd>
);

/** Words a tool runs across: `--p` (0 to 1) is how far. */
export const Sweep: React.FC<{ t: ThemeId; as?: 'highlight' | 'underline' | 'strikeout' | 'select'; name?: string; children: React.ReactNode }> = ({ t, as = 'highlight', name, children }) => (
  <span className="hc-sweep" data-as={as} data-name={name} style={hue(t)}>
    {children}
  </span>
);

/** The system's own pointer shapes, so it is read as a mouse and nothing else. */
export const Ptr = () => {
  const beam = 'M3 2c2.4 0 4 .8 4 2.6v20.8C7 27.2 5.4 28 3 28M11 2C8.6 2 7 2.8 7 4.6v20.8c0 1.8 1.6 2.6 4 2.6';
  const cross = 'M10 1v18M1 10h18';
  return (
    <div className="hc-ptr" data-shape="arrow">
      <svg data-for="arrow" viewBox="0 0 20 26" width="20" height="26">
        <path d="M2 1.8v18.4l4.6-4.3 2.9 6.9 3.3-1.4-2.9-6.7h6.3z" fill="#181715" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
      <svg data-for="text" viewBox="0 0 14 30" width="14" height="30" fill="none" strokeLinecap="round">
        <path d={beam} stroke="#fff" strokeWidth="4" />
        <path d={beam} stroke="#181715" strokeWidth="1.8" />
      </svg>
      <svg data-for="cross" viewBox="0 0 20 20" width="20" height="20" fill="none">
        <path d={cross} stroke="#fff" strokeWidth="3.6" />
        <path d={cross} stroke="#181715" strokeWidth="1.5" />
      </svg>
    </div>
  );
};

/** The menu beside a selection: themes above, what to do with the words below. */
export const SelMenu: React.FC<{ themes?: ThemeId[]; children?: React.ReactNode }> = ({ themes = ['key', 'ask', 'like'], children }) => (
  <div className="hc-pop hc-selmenu" data-pop="select">
    <div className="hc-choice">
      <div className="hc-chips">
        {themes.map((t) => (
          <span key={t} className="hc-chip" data-theme={t}>
            <Flag t={t} />
            {THEMES[t].name}
          </span>
        ))}
        <span className="hc-chip" data-act="new">
          <Plus />
          New theme
        </span>
      </div>
      {children}
    </div>
    <hr />
    <div className="hc-seltools">
      <span className="hc-do" data-act="highlight">
        Highlight
      </span>
      {(['underline', 'strikeout', 'terminology'] as const).map((id) => (
        <span key={id} className="hc-tool" data-act={id}>
          <ToolIcon id={id} />
        </span>
      ))}
      <Sep />
      {['?', '*', '!'].map((c) => (
        <span key={c} className="hc-tool hc-react" data-act={c}>
          {c}
        </span>
      ))}
      <Sep />
      <span className="hc-tool" data-act="note">
        <ToolIcon id="note" />
      </span>
      <span className="hc-tool">
        <Quote />
      </span>
    </div>
  </div>
);

/** The small dots before a mark, one for each theme it has beyond its first. */
export const ExtraDot: React.FC<{ t: ThemeId }> = ({ t }) => <span className="hc-dot" style={hue(t)} />;
