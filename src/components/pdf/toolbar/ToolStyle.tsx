/**
 * The toolbar's Style button: the colour of the tool in hand, and behind it everything that tool can
 * be set to. It closes only on a press outside or Escape, never on a choice, so several can be tried
 * in a row and each change is seen on the page.
 */

import React from 'react';
import { BracketSide, NoteStyle, StrokeStyle, TextAlign, TextFont, type MaskMode } from '../annotationModel';
import {
  AlignPicker,
  BracketSidePicker,
  ColorPalette,
  EmphasisPicker,
  FontPicker,
  MaskModePicker,
  NoteStylePicker,
  StrokeStylePicker,
  TextSizePicker,
  WeightPicker
} from '../StyleControls';
import { UserSettings } from '../../../types';
import { BarPanel } from '../../ReadingBar';

const Option: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="opt">
    <span>{label}</span>
    {children}
  </div>
);

export interface ToolStyleProps {
  /** The tool in hand has nothing to set. */
  disabled: boolean;
  /** The tool's name, for the button and the panel. */
  label: string;
  color: string;
  themes: UserSettings['activeThemes'];
  customColors?: string[];
  onColorChange: (color: string, themeId: string | null) => void;
  /** The handlers below are present only for tools that have the option. */
  weight?: number;
  onWeightChange?: (weight: number) => void;
  strokeStyle?: StrokeStyle;
  onStrokeStyleChange?: (style: StrokeStyle) => void;
  noteStyle?: NoteStyle;
  onNoteStyleChange?: (style: NoteStyle) => void;
  bracketSide?: BracketSide;
  onBracketSideChange?: (side: BracketSide) => void;
  maskMode?: MaskMode;
  onMaskModeChange?: (mode: MaskMode) => void;
  text?: {
    size: number;
    onSize: (size: number) => void;
    align: TextAlign;
    onAlign: (align: TextAlign) => void;
    font: TextFont;
    onFont: (font: TextFont) => void;
    bold: boolean;
    onBold: (bold: boolean) => void;
    italic: boolean;
    onItalic: (italic: boolean) => void;
  };
  /** Opens the panel from outside: arming a tool shows its options. */
  forceOpen: boolean;
  onForceHandled?: () => void;
  /** Tells the workspace what is on screen, so a second tap on the tool closes it. */
  onOpenChange: (open: boolean) => void;
}

export const ToolStyle: React.FC<ToolStyleProps> = ({ disabled, label, color, themes, customColors, onColorChange, text, forceOpen, onForceHandled, onOpenChange, ...o }) => (
  <BarPanel
    label={disabled ? 'Style' : `${label} options`}
    tip={disabled ? 'This tool has no style to set' : `Colour and style of ${label.toLowerCase()}`}
    panelLabel={`${label} options`}
    width={268}
    disabled={disabled}
    forceOpen={forceOpen}
    onForceHandled={onForceHandled}
    onOpenChange={onOpenChange}
    button={
      <>
        <span aria-hidden="true" className="tool-swatch" style={{ '--c': color } as React.CSSProperties} />
        <span className="wide-label">Style</span>
      </>
    }
  >
    {() => (
      <>
        <div className="pop-head">{label}</div>
        {o.onMaskModeChange && (
          <Option label="What to black out">
            <MaskModePicker value={o.maskMode ?? 'box'} onChange={o.onMaskModeChange} />
          </Option>
        )}
        <Option label="Colour">
          <ColorPalette color={color} themes={themes} customColors={customColors} onChange={onColorChange} />
        </Option>
        {o.onWeightChange && (
          <Option label="Thickness">
            <WeightPicker weight={o.weight} color={color} onChange={o.onWeightChange} swatchScale={1400} />
          </Option>
        )}
        {o.onStrokeStyleChange && (
          <Option label="Line">
            <StrokeStylePicker value={o.strokeStyle} color={color} onChange={o.onStrokeStyleChange} />
          </Option>
        )}
        {o.onNoteStyleChange && (
          <Option label="Paper">
            <NoteStylePicker value={o.noteStyle} color={color} onChange={o.onNoteStyleChange} />
          </Option>
        )}
        {o.onBracketSideChange && (
          <Option label="Opens">
            <BracketSidePicker value={o.bracketSide} onChange={o.onBracketSideChange} />
          </Option>
        )}
        {text && (
          <>
            <Option label="Font">
              <FontPicker value={text.font} onChange={text.onFont} />
            </Option>
            <Option label="Weight and slant">
              <EmphasisPicker bold={text.bold} italic={text.italic} onBoldChange={text.onBold} onItalicChange={text.onItalic} />
            </Option>
            <Option label="Size">
              <TextSizePicker value={text.size} color={color} onChange={text.onSize} />
            </Option>
            <Option label="Alignment">
              <AlignPicker value={text.align} color={color} onChange={text.onAlign} />
            </Option>
          </>
        )}
      </>
    )}
  </BarPanel>
);
