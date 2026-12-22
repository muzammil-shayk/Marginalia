/**
 * Settings: reading preferences, the reader's own ink colours and the terminology colour.
 */

import React from 'react';
import { ChevronDown, Plus, X } from '../icons';
import { UserSettings } from '../../types';
import { ThemeFlag } from '../ui/ThemeFlag';

type Update = (updater: (prev: UserSettings) => UserSettings) => void;

export const SettingsReading: React.FC<{ onUpdateSettings: Update; settings: UserSettings }> = ({ onUpdateSettings, settings }) => (
  <section id="settings-reading-preferences-section" aria-labelledby="reading-heading" className="set-section !border-t-0 !pt-0">
    <h2 id="reading-heading" className="title-hand">
      Reading
    </h2>
    <div className="set-row">
      <div>
        <h3>Dark Mode</h3>
        <small>Switch to a darker theme for low-light environments</small>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={settings.darkMode}
        aria-label="Dark mode"
        onClick={() => onUpdateSettings((p) => ({ ...p, darkMode: !p.darkMode }))}
        className="switch"
      />
    </div>
    <div className="set-row">
      <div>
        <h3>Typography</h3>
        <small>For the text of EPUB, DOCX and TXT documents</small>
      </div>
      <span className="pick">
        <select aria-label="Typography" value={settings.typography} onChange={(e) => onUpdateSettings((p) => ({ ...p, typography: e.target.value }))}>
          <option value="Literata (Default)">Literata (Default)</option>
          <option value="Newsreader">Newsreader</option>
          <option value="System Serif">Georgia / Classic Serif</option>
          <option value="Plus Jakarta Sans">Modern Sans-Serif</option>
        </select>
        <ChevronDown />
      </span>
    </div>
    <div className="set-row">
      <div>
        <h3>Font Size</h3>
        <small className="tabular-nums">{settings.fontSize}px</small>
      </div>
      <input
        type="range"
        aria-label="Font Size"
        min={14}
        max={26}
        value={settings.fontSize}
        onChange={(e) => onUpdateSettings((p) => ({ ...p, fontSize: Number(e.target.value) }))}
        className="w-[260px] max-w-full accent-[var(--accent)] cursor-pointer"
      />
    </div>
    <div id="settings-profile-section" className="set-row">
      <label htmlFor="settings-name">
        <h3>Your name</h3>
        <small>Signs the notes and annotations you write. Stays on this computer.</small>
      </label>
      <input
        id="settings-name"
        type="text"
        value={settings.name}
        onChange={(e) => onUpdateSettings((p) => ({ ...p, name: e.target.value }))}
        placeholder="Reader"
        className="field"
      />
    </div>
    {/* Sound (page turns, background sound) goes here: one `.set-row` each, like the rows above. */}
  </section>
);

/** One colour, not a list: every terminology mark reads this setting live, so a change recolours them all. */
export const TerminologyRow: React.FC<{ settings: UserSettings; onUpdateSettings: Update }> = ({ settings, onUpdateSettings }) => (
  <div id="settings-terminology-section" className="set-row border-t border-[var(--line)]">
    <div className="flex items-start gap-3">
      <span className="mt-1">
        <ThemeFlag color={settings.terminologyColor} cut="term" />
      </span>
      <span className="min-w-0">
        <h3>Terminology</h3>
        <small>The colour of every term, in every document, including those already marked.</small>
      </span>
    </div>
    <span className="text-[12.5px] text-[var(--muted)] uppercase tabular-nums">{settings.terminologyColor}</span>
    <label title="Click to change the terminology colour" className="swatch" style={{ backgroundColor: settings.terminologyColor }}>
      <span className="sr-only">Terminology colour</span>
      <input type="color" value={settings.terminologyColor} onChange={(e) => onUpdateSettings((p) => ({ ...p, terminologyColor: e.target.value }))} />
    </label>
  </div>
);

/** The reader's own ink colours, offered wherever a colour is picked. */
export const CustomColors: React.FC<{
  MAX_CUSTOM_COLORS: number;
  handleAddCustomColor: () => void;
  handleRemoveCustomColor: (index: number) => void;
  handleUpdateCustomColor: (index: number, color: string) => void;
  settings: UserSettings;
}> = ({ MAX_CUSTOM_COLORS, handleAddCustomColor, handleRemoveCustomColor, handleUpdateCustomColor, settings }) => (
  <section id="settings-custom-colors-section" aria-labelledby="colours-heading" className="set-section">
    <h2 id="colours-heading" className="title-hand">
      Your colours
    </h2>
    <p className="set-note mb-3">
      These appear in every colour picker in the annotating workspace, next to your themes — for ink that is just ink, without
      inventing a theme to justify it.
    </p>
    {settings.customColors?.length ? (
      <ul className="flex flex-wrap gap-4 mb-3">
        {settings.customColors.map((color, index) => (
          <li key={index} className="flex items-center gap-1.5">
            <label title="Click to change this colour" className="swatch" style={{ backgroundColor: color }}>
              <span className="sr-only">Change colour {color}</span>
              <input type="color" value={color} onChange={(e) => handleUpdateCustomColor(index, e.target.value)} />
            </label>
            <span className="text-[12px] text-[var(--muted)] uppercase tabular-nums">{color.replace('#', '')}</span>
            <button type="button" onClick={() => handleRemoveCustomColor(index)} title="Remove this colour" aria-label={`Remove colour ${color}`} className="icon-btn small">
              <X />
            </button>
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-[var(--muted)] mb-3">No colours of your own yet. Add one and it will show up in every picker.</p>
    )}
    <button type="button" onClick={handleAddCustomColor} disabled={(settings.customColors?.length ?? 0) >= MAX_CUSTOM_COLORS} className="btn small">
      <Plus />
      Add colour
    </button>
  </section>
);
