/**
 * Settings for the desktop app.
 *
 * Rewritten from the hosted-web version, which opened with an account card, an email address and
 * a "Free" subscription with a Manage button that did nothing. Marginalia has no accounts and no
 * server; those were props. What remains is the set of things that genuinely change how the app
 * behaves, plus the one control a desktop app owes its user and a web page cannot offer: saying
 * where on their own disk the documents live.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, FolderOpen, Loader2, Info, RotateCcw } from './icons';
import { Screen, TransitionType, UserSettings } from '../types';
import { markManualUpdateCheck } from './UpdatePrompt';
import { ThemeManager } from './ThemeManager';
import { localThemeStore } from './themeStore';
import { folderNotice, type SwitchResult } from '../hooks/librarySwitch';
import {
  AppInfo,
  StorageInfo,
  UpdateStatus,
  desktopBridge,
  fetchGeminiConfig,
  getAiEnabled,
  setAiEnabled,
  saveGeminiConfig,
  type GeminiConfig,
  type StorageChangeResult,
  fetchStorageInfo,
  listStoredDocuments
} from '../utils/documentStorage';
import { plural } from '../utils/plural';
import { SettingsAbout } from './settings/SettingsAbout';
import { SettingsReading, CustomColors, TerminologyRow } from './settings/SettingsReading';
import { SettingsSound } from './settings/SettingsSound';

interface SettingsScreenProps {
  settings: UserSettings;
  onUpdateSettings: (updater: (prev: UserSettings) => UserSettings) => void;
  onNavigate: (screen: Screen, transition?: TransitionType) => void;
  isDark?: boolean;
  /** Runs a change of library folder without carrying the old library's settings along (App). */
  onChangeStorage: (change: () => Promise<StorageChangeResult>) => Promise<SwitchResult & { moved?: number }>;
  /** Opens the What's New changelog modal. */
  onOpenChangelog?: () => void;
  /** Opens the first-run picture tour again. */
  onShowTutorial?: () => void;
}

const CHANGING_NOTICE = 'Changing the folder. Marginalia can be used again when this is done.';

function formatBytes(bytes: number): string {
  if (!bytes) return '0 MB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  onUpdateSettings,
  onNavigate,
  isDark = false,
  onChangeStorage,
  onOpenChangelog,
  onShowTutorial
}) => {
  const bridge = desktopBridge();
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [libraryStats, setLibraryStats] = useState<{ count: number; bytes: number } | null>(null);
  const [isChangingFolder, setIsChangingFolder] = useState(false);
  const [storageNotice, setStorageNotice] = useState<{ text: string; warn: boolean } | null>(null);

  /**
   * The Gemini key, held only as a draft here.
   *
   * The saved key never travels back to the renderer — the status endpoint reports whether one is
   * set and which model will be used, and nothing more. There is no reason for the page to hold a
   * credential it only ever writes.
   */
  const [geminiConfig, setGeminiConfig] = useState<GeminiConfig | null>(null);
  const [geminiKeyDraft, setGeminiKeyDraft] = useState('');
  const [geminiModelDraft, setGeminiModelDraft] = useState('');
  const [geminiSaving, setGeminiSaving] = useState(false);
  const [geminiSaved, setGeminiSaved] = useState(false);

  /** AI features are opt-in, off by default (kept in the desktop shell's config). */
  const [aiOn, setAiOn] = useState(false);
  const [aiSaving, setAiSaving] = useState(false);
  useEffect(() => {
    void getAiEnabled().then(setAiOn);
  }, []);
  // Nothing about the key is asked for while AI is off.
  useEffect(() => {
    if (aiOn) void fetchGeminiConfig().then(setGeminiConfig);
  }, [aiOn]);
  const toggleAi = async () => {
    setAiSaving(true);
    setAiOn(await setAiEnabled(!aiOn));
    setAiSaving(false);
  };

  const persistGeminiConfig = useCallback(
    async (options?: { clear?: boolean }) => {
      setGeminiSaving(true);
      const update: { apiKey?: string; model?: string } = {};
      if (options?.clear) update.apiKey = '';
      else if (geminiKeyDraft.trim()) update.apiKey = geminiKeyDraft.trim();
      if (geminiModelDraft.trim()) update.model = geminiModelDraft.trim();
      const next = await saveGeminiConfig(update);
      if (next) setGeminiConfig(next);
      else setGeminiConfig(await fetchGeminiConfig());
      // The draft is dropped either way: leaving a key sitting in an input is exactly the habit
      // this field should not encourage.
      setGeminiKeyDraft('');
      setGeminiSaving(false);
      setGeminiSaved(true);
      window.setTimeout(() => setGeminiSaved(false), 2000);
    },
    [geminiKeyDraft, geminiModelDraft]
  );

  const loadStorage = useCallback(async () => {
    const [info, documents] = await Promise.all([fetchStorageInfo(), listStoredDocuments()]);
    setStorage(info);
    setLibraryStats({
      count: documents.length,
      bytes: documents.reduce((total, d) => total + (d.originalBytes || 0), 0)
    });
  }, []);

  useEffect(() => {
    void loadStorage();
    void bridge?.getAppInfo().then(setAppInfo);
    // `bridge` is a stable object from the preload script, so this runs once per mount.
  }, [loadStorage, bridge]);

  // ── Auto-update ──────────────────────────────────────────────────────────
  const [autoUpdateEnabled, setAutoUpdateEnabled] = useState(true);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({ state: 'idle' });

  useEffect(() => {
    if (!bridge) return;
    void bridge.getAutoUpdatePreference().then(setAutoUpdateEnabled);
    return bridge.onUpdateStatus(setUpdateStatus);
  }, [bridge]);

  const handleToggleAutoUpdate = () => {
    if (!bridge) return;
    const next = !autoUpdateEnabled;
    setAutoUpdateEnabled(next);
    void bridge.setAutoUpdatePreference(next);
  };

  const handleCheckForUpdates = () => {
    if (!bridge) return;
    setUpdateStatus({ state: 'checking' });
    markManualUpdateCheck(bridge.checkForUpdates());
  };

  const changeFolder = async (change: () => Promise<StorageChangeResult>, done: (moved?: number) => string) => {
    setIsChangingFolder(true);
    setStorageNotice({ text: CHANGING_NOTICE, warn: true });
    const { text, warn, reread } = await folderNotice(() => onChangeStorage(change), (result) => done(result.moved));
    if (reread) await loadStorage();
    setStorageNotice(text ? { text, warn } : null);
    setIsChangingFolder(false);
  };

  const handleChangeFolder = async () => {
    if (!bridge) return;
    await changeFolder(
      () => bridge.chooseStorageDir(),
      (moved) => (moved ? `Moved ${plural(moved, 'file')} to the new folder.` : 'Storage folder changed.')
    );
  };

  const handleResetFolder = async () => {
    if (!bridge) return;
    await changeFolder(
      () => bridge.resetStorageDir(),
      () => 'Your documents are back in the default folder.'
    );
  };

  const [expandedLegalDoc, setExpandedLegalDoc] = useState<'privacy' | 'terms' | null>(null);

  const themeStore = useMemo(() => localThemeStore(settings.activeThemes, onUpdateSettings), [settings.activeThemes, onUpdateSettings]);

  /**
   * The reader's own ink colours.
   *
   * Capped, because these are meant to be reachable in one press from a strip beside a mark —
   * a palette of thirty defeats the purpose and pushes the strip off the screen.
   */
  const MAX_CUSTOM_COLORS = 8;

  const handleAddCustomColor = () => {
    onUpdateSettings((prev) => {
      const existing = prev.customColors ?? [];
      if (existing.length >= MAX_CUSTOM_COLORS) return prev;
      // A distinct starting colour, so a newly added swatch is visibly its own rather than a
      // duplicate of the one beside it.
      const seed = ['#0ea5e9', '#f43f5e', '#84cc16', '#a855f7', '#f59e0b', '#14b8a6', '#6366f1', '#ec4899'];
      const next = seed.find((c) => !existing.includes(c)) ?? '#0ea5e9';
      return { ...prev, customColors: [...existing, next] };
    });
  };

  const handleUpdateCustomColor = (index: number, color: string) => {
    onUpdateSettings((prev) => ({
      ...prev,
      customColors: (prev.customColors ?? []).map((c, i) => (i === index ? color : c))
    }));
  };

  const handleRemoveCustomColor = (index: number) => {
    onUpdateSettings((prev) => ({
      ...prev,
      customColors: (prev.customColors ?? []).filter((_, i) => i !== index)
    }));
  };

  return (
    <main className="screen" tabIndex={-1}>
      <div className="page-col set-page">
        <header className="app-drag page-head">
          <h1 className="title-hand">Settings</h1>
        </header>

        {/* Two columns in a wide window, one after the other in a narrow one. Sections are placed so both end at a similar height. */}
        <div className="set-cols">
          <div>
            <SettingsReading onUpdateSettings={onUpdateSettings} settings={settings} />
            <SettingsSound />

            {/* STORAGE — where documents actually live on disk. */}
            <section id="settings-storage-section" aria-labelledby="storage-heading" className="set-section">
              <h2 id="storage-heading" className="title-hand">
                Storage
              </h2>
              <p className="set-note">
                Documents folder. Documents, their original files and your marks are kept here. Reading, annotating and tagging never
                leave this computer.
                {storage && storage.retentionDays > 0 && <> Documents are deleted automatically after {storage.retentionDays} days.</>}
              </p>
              <p className="mt-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 break-all select-text" title={storage?.location}>
                {storage?.location || 'Locating…'}
              </p>
              {libraryStats && (
                <p className="set-note mt-1.5 tabular-nums">
                  {plural(libraryStats.count, 'document')} · {formatBytes(libraryStats.bytes)} of original files
                </p>
              )}

              {storageNotice && (
                <p className="mt-2 flex items-start gap-1.5">
                  {storageNotice.warn ? <Info className="w-4 h-4 shrink-0 mt-0.5" /> : <Check className="w-4 h-4 shrink-0 mt-0.5" />}
                  <span className="min-w-0 [overflow-wrap:anywhere]">{storageNotice.text}</span>
                </p>
              )}
              {/* Outside #app-container, which is inert while the folder changes, so it is still announced. */}
              {typeof document !== 'undefined' &&
                createPortal(
                  <div role="status" className="sr-only">
                    {storageNotice?.text}
                  </div>,
                  document.body
                )}

              {bridge ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 pt-3">
                    <button type="button" onClick={() => void handleChangeFolder()} disabled={isChangingFolder} className="btn">
                      {isChangingFolder ? <Loader2 className="animate-spin" /> : <FolderOpen />}
                      Change Folder…
                    </button>
                    <button type="button" onClick={() => void bridge.revealStorageDir()} className="btn">
                      Show in {appInfo?.platform === 'darwin' ? 'Finder' : 'File Explorer'}
                    </button>
                  </div>
                  {/* The way home: always said, and one press when the library is elsewhere. */}
                  {appInfo && storage && (
                    <div className="set-row mt-2">
                      <div>
                        <h3>Default folder</h3>
                        {storage.location === appInfo.defaultStorageDir ? (
                          <small>Your documents are in the default folder.</small>
                        ) : (
                          <>
                            <small className="[overflow-wrap:anywhere]">{appInfo.defaultStorageDir}</small>
                            <small>Your documents move back with you.</small>
                          </>
                        )}
                      </div>
                      {storage.location !== appInfo.defaultStorageDir && (
                        <button type="button" onClick={() => void handleResetFolder()} disabled={isChangingFolder} className="btn">
                          <RotateCcw />
                          Move Back to Default
                        </button>
                      )}
                    </div>
                  )}
                  <p className="set-note mt-2">
                    When you change folder, “Use That Folder As It Is” opens whatever library is already in it (none, if it is empty) and
                    moves nothing.
                  </p>
                </>
              ) : (
                <p className="set-note pt-2">Choosing a folder needs the installed app. Set MARGINALIA_STORE_DIR to change it here.</p>
              )}
            </section>

            {/* AI FEATURES — optional and off by default; the key is asked for only once they are on. */}
            <section id="settings-ai-section" aria-labelledby="ai-heading" className="set-section">
              <h2 id="ai-heading" className="title-hand">
                AI features (optional)
              </h2>
              <div className="set-row">
                <div>
                  <h3>AI features</h3>
                  <small>Off by default. Marginalia works fully without them, and nothing is sent anywhere.</small>
                </div>
                <button type="button" role="switch" aria-checked={aiOn} aria-label="AI features" disabled={aiSaving} onClick={() => void toggleAi()} className="switch" />
              </div>

              {aiOn && (
                <div className="space-y-3 pt-2">
                  <p className="set-note max-w-prose">
                    AI features need a Google Gemini key. It is stored on this computer, beside your library, and is sent to Google only
                    when you press an AI button. Create a free one at <span className="text-[var(--text)] select-text">aistudio.google.com/apikey</span>.
                  </p>
                  <p className="set-note">
                    {geminiConfig === null
                      ? 'Checking…'
                      : geminiConfig.configured
                        ? geminiConfig.source === 'environment'
                          ? 'A key is set in this device’s environment.'
                          : 'A key is saved on this computer.'
                        : 'No key set.'}
                  </p>
                  <label className="block space-y-1">
                    <span>{geminiConfig?.configured ? 'Replace the key' : 'API key'}</span>
                    <input
                      type="password"
                      value={geminiKeyDraft}
                      onChange={(e) => setGeminiKeyDraft(e.target.value)}
                      placeholder={geminiConfig?.configured ? '••••••••••••••••' : 'Paste your Gemini API key'}
                      spellCheck={false}
                      autoComplete="off"
                      className="field"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span>
                      Model <span className="text-[var(--muted)]">(leave as it is unless a model is retired)</span>
                    </span>
                    <input
                      type="text"
                      value={geminiModelDraft}
                      onChange={(e) => setGeminiModelDraft(e.target.value)}
                      placeholder={geminiConfig?.model ?? 'gemini-flash-latest'}
                      spellCheck={false}
                      className="field"
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void persistGeminiConfig()}
                      disabled={geminiSaving || (!geminiKeyDraft.trim() && !geminiModelDraft.trim())}
                      className="btn primary"
                    >
                      {geminiSaving ? 'Saving…' : 'Save'}
                    </button>
                    {geminiConfig?.source === 'settings' && (
                      <button type="button" onClick={() => void persistGeminiConfig({ clear: true })} disabled={geminiSaving} className="btn">
                        Remove key
                      </button>
                    )}
                    <span role="status" className="set-note">
                      {geminiSaved ? 'Saved' : ''}
                    </span>
                  </div>
                </div>
              )}
            </section>
          </div>

          <div>
            {/* THEMES: list, create, rename, recolour, delete (ThemeManager). */}
            <ThemeManager store={themeStore} isDark={isDark}>
              <TerminologyRow settings={settings} onUpdateSettings={onUpdateSettings} />
            </ThemeManager>

            <CustomColors MAX_CUSTOM_COLORS={MAX_CUSTOM_COLORS} handleAddCustomColor={handleAddCustomColor} handleRemoveCustomColor={handleRemoveCustomColor} handleUpdateCustomColor={handleUpdateCustomColor} settings={settings} />

            <SettingsAbout appInfo={appInfo} autoUpdateEnabled={autoUpdateEnabled} bridge={bridge} expandedLegalDoc={expandedLegalDoc} handleCheckForUpdates={handleCheckForUpdates} handleToggleAutoUpdate={handleToggleAutoUpdate} onOpenChangelog={onOpenChangelog} onShowTutorial={onShowTutorial} setExpandedLegalDoc={setExpandedLegalDoc} updateStatus={updateStatus} />
          </div>
        </div>
      </div>
    </main>
  );
};
