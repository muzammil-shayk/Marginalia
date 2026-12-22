/**
 * Settings → Themes: every theme as a colour swatch and a name, with create, rename, recolour and
 * delete (confirmed). Works through a `ThemeStore`, the same one the pop-over's "+ New theme" uses.
 */

import React, { useEffect, useRef, useState } from 'react';
import { listStoredDocuments } from '../utils/documentStorage';
import { themeUsage } from '../utils/themes';
import { plural } from '../utils/plural';
import { Check, Plus } from './icons';
import { ThemeFlag } from './ui/ThemeFlag';
import { THEME_COLOR_PALETTES, nextFreeColor, type PaletteName, type ThemeStore } from './themeStore';

const PALETTES = Object.keys(THEME_COLOR_PALETTES) as PaletteName[];

/** The palette: three moods of the app's theme colours, plus the free picker. */
export const PalettePicker: React.FC<{ value: string; onPick: (hex: string) => void; label: string }> = ({ value, onPick, label }) => {
  const [tab, setTab] = useState<PaletteName>(
    () => PALETTES.find((p) => THEME_COLOR_PALETTES[p].some((c) => c.hex.toLowerCase() === value.toLowerCase())) ?? 'mindful'
  );
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <div role="tablist" aria-label={`${label} palettes`} className="flex-1 flex items-center gap-1 p-0.5 bg-black/5 dark:bg-white/5 rounded-full text-[11px]">
          {PALETTES.map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={tab === p}
              onClick={() => setTab(p)}
              className={`flex-1 py-1 rounded-full capitalize font-medium transition-colors cursor-pointer ${
                tab === p
                  ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-paper shadow-2xs font-semibold'
                  : 'text-muted hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
        <label
          title="Any colour"
          className="relative w-7 h-7 shrink-0 rounded-full border border-black/10 dark:border-white/20 cursor-pointer overflow-hidden focus-within:ring-2 focus-within:ring-gold"
          style={{ background: 'conic-gradient(#e06d53, #d97706, #52796f, #3b5a70, #5e60ce, #7209b7, #e06d53)' }}
        >
          <span className="sr-only">Any colour</span>
          <input type="color" value={value} onChange={(e) => onPick(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer" />
        </label>
      </div>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-4 gap-1.5">
        {THEME_COLOR_PALETTES[tab].map((c) => {
          const on = value.toLowerCase() === c.hex.toLowerCase();
          return (
            <button
              key={c.hex}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(c.hex)}
              className={`flex flex-col items-center gap-1 p-1.5 rounded-xl border transition-colors cursor-pointer ${
                on ? 'border-gold bg-gold/10' : 'border-transparent hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <span className="w-5 h-5 rounded-full flex items-center justify-center border border-black/10" style={{ backgroundColor: c.hex }}>
                {on && <Check className="w-3 h-3 text-white" weight="bold" />}
              </span>
              <span className="text-[10px] text-stone-700 dark:text-stone-300 truncate max-w-full">{c.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

type Mode = { kind: 'idle' } | { kind: 'recolor' | 'rename' | 'delete'; id: string } | { kind: 'create' };

/** `children`: rows that belong under the list (Settings puts terminology there). */
export const ThemeManager: React.FC<{ store: ThemeStore; isDark: boolean; children?: React.ReactNode }> = ({ store, children }) => {
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [draft, setDraft] = useState('');
  const [draftColor, setDraftColor] = useState('#52796f');
  const [error, setError] = useState<string | null>(null);
  const only = store.themes.length <= 1;
  /** How many marks across the library sit under the theme being deleted (read when asked). */
  const [usage, setUsage] = useState<number | null>(null);
  const deletingId = mode.kind === 'delete' ? mode.id : null;
  useEffect(() => {
    setUsage(null);
    if (!deletingId) return;
    let cancelled = false;
    void listStoredDocuments().then((metas) => !cancelled && setUsage(themeUsage(metas, deletingId)));
    return () => {
      cancelled = true;
    };
  }, [deletingId]);

  const open = (next: Mode, name = '', color = '') => {
    setMode(next);
    setDraft(name);
    if (color) setDraftColor(color);
    setError(null);
  };
  const close = () => open({ kind: 'idle' });
  // What closed a row's form is gone with it, so focus would fall to the page: put it on `to`.
  const sectionRef = useRef<HTMLElement>(null);
  const back = useRef<string | null>(null);
  const done = (to: string) => {
    back.current = to;
    close();
  };
  const rowButton = (id: string, n: number) => `[data-theme-row="${id}"] button:nth-of-type(${n})`;
  const NEW = '[data-new-theme]';
  useEffect(() => {
    if (mode.kind !== 'idle' || !back.current) return;
    sectionRef.current?.querySelector<HTMLElement>(back.current)?.focus();
    back.current = null;
  }, [mode]);
  // `keyed`: Enter or Escape. A blur means focus is already on its way elsewhere.
  const commitRename = (id: string, keyed = false) => {
    const finish = () => (keyed ? done(rowButton(id, 1)) : close());
    const current = store.themes.find((t) => t.id === id);
    if (!current || draft.trim() === current.name) return finish();
    const r = store.rename(id, draft);
    if ('error' in r) setError(r.error);
    else finish();
  };
  const submitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const r = store.create(draft, draftColor);
    if ('error' in r) setError(r.error);
    else done(NEW);
  };

  return (
    <section ref={sectionRef} id="settings-active-themes-section" aria-labelledby="theme-manager-title" className="set-section">
      <h2 id="theme-manager-title" className="title-hand">
        Themes
      </h2>
      <p className="set-note mb-2">Each theme has a colour and its own cut of tab, so close colours can still be told apart.</p>

      <ul>
        {store.themes.map((theme, index) => {
          const recoloring = mode.kind === 'recolor' && mode.id === theme.id;
          const renaming = mode.kind === 'rename' && mode.id === theme.id;
          const deleting = mode.kind === 'delete' && mode.id === theme.id;
          return (
            <li key={theme.id} data-theme-row={theme.id} className="border-t border-[var(--line)]">
              <div className="flex items-center gap-2 min-h-11 py-1">
                <ThemeFlag color={theme.color} cut={index} />
                <div className="flex-1 min-w-0 pl-1">
                  {renaming ? (
                    <input
                      autoFocus
                      value={draft}
                      aria-label={`Rename ${theme.name}`}
                      aria-invalid={Boolean(error)}
                      onChange={(e) => {
                        setDraft(e.target.value);
                        setError(null);
                      }}
                      onBlur={() => commitRename(theme.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault(); // else the same Enter presses the button focus lands on
                          commitRename(theme.id, true);
                        }
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          done(rowButton(theme.id, 1));
                        }
                      }}
                      className="field"
                    />
                  ) : (
                    <span className="block truncate" title={theme.name}>
                      {theme.name}
                    </span>
                  )}
                </div>
                <button type="button" onClick={() => open({ kind: 'rename', id: theme.id }, theme.name)} aria-label={`Rename ${theme.name}`} className="btn plain small">
                  Rename
                </button>
                <button type="button" onClick={() => (recoloring ? close() : open({ kind: 'recolor', id: theme.id }))} aria-label={`Change the colour of ${theme.name}`} aria-expanded={recoloring} className="btn plain small">
                  Colour
                </button>
                <button
                  type="button"
                  onClick={() => open({ kind: 'delete', id: theme.id })}
                  disabled={only}
                  aria-label={`Delete ${theme.name}`}
                  title={only ? 'At least one theme is needed' : undefined}
                  className="btn plain small"
                >
                  Delete
                </button>
              </div>

              {renaming && error && (
                <p role="alert" className="field-error pb-2">
                  {error}
                </p>
              )}

              {recoloring && (
                <div className="pb-3 max-w-sm">
                  <div className="flex items-center justify-between py-2">
                    <span className="set-note">Colour for {theme.name}</span>
                    <button type="button" onClick={() => done(rowButton(theme.id, 2))} className="btn small">
                      Done
                    </button>
                  </div>
                  <PalettePicker value={theme.color} onPick={(hex) => store.recolor(theme.id, hex)} label={`Colour for ${theme.name}`} />
                </div>
              )}

              {deleting && (
                <div role="alertdialog" aria-label={`Delete ${theme.name}?`} className="set-row pb-3">
                  <p className="set-note">
                    Delete <span className="font-semibold text-[var(--text)]">{theme.name}</span>?{' '}
                    {usage
                      ? `${plural(usage, 'mark')} across My Collections ${usage === 1 ? 'is' : 'are'} filed under it. They keep their colour and show as Untitled.`
                      : 'Marks filed under it keep their colour.'}
                  </p>
                  <div className="flex items-center gap-2">
                    <button type="button" autoFocus onClick={() => done(rowButton(theme.id, 3))} className="btn small">
                      Keep
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = store.themes[index + 1] ?? store.themes[index - 1];
                        store.remove(theme.id);
                        done(next ? rowButton(next.id, 1) : NEW);
                      }}
                      className="btn small danger"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {children}

      {mode.kind === 'create' ? (
        <form onSubmit={submitCreate} className="mt-3 pt-3 border-t border-[var(--line)] max-w-sm space-y-3">
          <label className="block space-y-1">
            <span>New theme name</span>
            <input
              autoFocus
              value={draft}
              aria-invalid={Boolean(error)}
              onChange={(e) => {
                setDraft(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  done(NEW);
                }
              }}
              placeholder="e.g. Ethics, Memory, Open questions"
              className="field"
            />
          </label>
          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
          <PalettePicker value={draftColor} onPick={setDraftColor} label="New theme colour" />
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => done(NEW)} className="btn plain">
              Cancel
            </button>
            <button type="submit" className="btn primary">
              <span className="w-2.5 h-2.5 rounded-full border border-white/40" style={{ backgroundColor: draftColor }} />
              Create theme
            </button>
          </div>
        </form>
      ) : (
        <button type="button" data-new-theme onClick={() => open({ kind: 'create' }, '', nextFreeColor(store.themes))} className="btn small mt-3">
          <Plus />
          New theme
        </button>
      )}
    </section>
  );
};
