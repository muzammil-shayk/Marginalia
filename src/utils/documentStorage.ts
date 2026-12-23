import type { TextStyle } from './pastedText';
/**
 * Client side of the local document store (see `src/services/documentStore.ts` for the server
 * half). Documents live on the machine's own filesystem instead of in the browser, so the app
 * is not bounded by the ~5MB `sessionStorage` quota, the original uploaded file is kept rather
 * than discarded the moment it is parsed, and annotations survive restarts. The browser holds
 * only an id and a bit of metadata; text, originals and annotations are fetched on demand.
 */

/**
 * One stored annotation. Deliberately opaque: the store round-trips these records verbatim and
 * never interprets them, so it does not need to model whatever the reader writes into them.
 */
export type Annotation = { id: string; [key: string]: unknown };

export interface StoredDocumentMeta {
  id: string;
  title: string;
  format: string;
  filename: string;
  wordCount: number;
  originalBytes: number;
  createdAt: string;
  updatedAt: string;
  /** Null when retention is off, which is the default — the document is kept until deleted. */
  expiresAt: string | null;
  annotationCount: number;
  /** The distinct theme ids tagged anywhere in this document, for the Home screen's theme dashboard. */
  themeIds: string[];
  /** How many marks this document carries under each theme id, keyed by `UserSettings.activeThemes[].id`. */
  themeCounts: Record<string, number>;
  /** How many annotations in this document are marked terminology, for the Home screen's Terminologies section. */
  terminologyCount: number;
  /** "N% completed" (0–100, rounded, the furthest point reached), or null when never read. */
  progressPercent: number | null;
  /** `'verbatim'` on pasted custom text: split it with `splitParagraphs(text, 'verbatim')` (utils/pastedText). */
  layout?: 'verbatim';
  /** The folder this document is in; null on the loose shelf. Absent only on one that was just added, which is loose. */
  folderId?: string | null;
  /**
   * @deprecated Thematic analysis was removed in 2.5.0 and the server no longer sends this; it is
   * always absent. Kept only until the last reader of it (Bookshelf) is removed.
   */
  analysis?: {
    analysedAt: string;
    primaryThemes: string[];
    themeCount: number;
  } | null;
  retentionDays?: number;
}

export interface StorageInfo {
  backend: string;
  /** Absolute path documents are written to, shown to the user in the library panel. */
  location: string;
  retentionDays: number;
}

/**
 * Uploads one parsed document: its extracted text as JSON, then the original file's raw bytes.
 *
 * Two requests, deliberately. A document's text is far too large to ride in a query string
 * (Node caps request headers at ~16KB, so anything past ~3,000 words is rejected outright),
 * and base64-ing the file into the JSON would inflate it by a third. Sending each in the shape
 * that suits it keeps both effectively unbounded.
 *
 * Unlike before, attaching the original is NOT best-effort for PDFs: the workspace renders the
 * real file, so a PDF whose bytes failed to store would open to an empty viewer. The error is
 * surfaced instead of swallowed, and the caller decides what to do about it.
 */
export async function storeUploadedDocument(params: {
  file: File;
  title: string;
  text: string;
  format: string;
}): Promise<StoredDocumentMeta> {
  const meta = await storePastedDocument({
    title: params.title,
    text: params.text,
    format: params.format,
    filename: params.file.name
  });

  const res = await fetch(
    `/api/documents/${meta.id}/original?filename=${encodeURIComponent(params.file.name)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: await params.file.arrayBuffer()
    }
  );
  if (!res.ok) {
    throw new Error('The document was saved, but its original file could not be stored.');
  }

  return { ...meta, originalBytes: params.file.size };
}

/**
 * Stores an imported HTML document, converting it to a PDF on the server on the way in.
 *
 * One request rather than the two an ordinary upload takes, because the bytes to store do not
 * exist until the conversion has run — the server prints the page and attaches the result
 * itself, so there is never a moment where a record exists without its renderable original.
 * See `POST /api/documents/from-html` for why the conversion happens at import time at all.
 */
export async function storeHtmlDocument(params: {
  title: string;
  text: string;
  html: string;
  filename: string;
}): Promise<StoredDocumentMeta> {
  const res = await fetch('/api/documents/from-html', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params)
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(detail.error || 'That HTML file could not be imported.');
  }
  return res.json();
}

/**
 * Stores a document that has no original file behind it — text pasted straight into the app.
 * Pass `layout: 'verbatim'` for pasted custom text so its line breaks and indentation are kept,
 * plus the clipboard's `text/html` as `html` to keep bold/italic/underline (sanitised server-side).
 */
export async function storePastedDocument(params: {
  title: string;
  text: string;
  format?: string;
  filename?: string;
  layout?: 'verbatim';
  html?: string;
}): Promise<StoredDocumentMeta> {
  const res = await fetch('/api/documents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: params.title,
      text: params.text,
      format: params.format || 'TXT',
      filename: params.filename,
      layout: params.layout,
      html: params.html
    })
  });

  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(detail.error || 'Failed to store the document on this device.');
  }
  return res.json();
}

/**
 * Re-fetches a stored document's text. Returns null when the document is gone — because it was
 * deleted from the library, or retired by the sweeper if retention was turned on — so callers
 * can tell that apart from a genuine failure.
 */
export async function fetchDocumentText(id: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/documents/${id}`);
    if (!res.ok) return null;
    const doc = await res.json();
    return typeof doc.text === 'string' ? doc.text : null;
  } catch {
    return null;
  }
}

/** A stored document's text with its layout and pasted formatting, or null when it is gone. */
export async function fetchDocumentContent(
  id: string
): Promise<{ text: string; layout?: 'verbatim'; textStyles?: TextStyle[] } | null> {
  try {
    const res = await fetch(`/api/documents/${id}`);
    if (!res.ok) return null;
    const doc = await res.json();
    if (typeof doc.text !== 'string') return null;
    return {
      text: doc.text,
      ...(doc.layout === 'verbatim' && { layout: 'verbatim' as const }),
      ...(Array.isArray(doc.textStyles) && { textStyles: doc.textStyles })
    };
  } catch {
    return null;
  }
}

/** Every document currently on disk, newest activity first; null when the library could not be read. */
export async function fetchDocuments(): Promise<StoredDocumentMeta[] | null> {
  try {
    const res = await fetch('/api/documents');
    if (!res.ok) return null;
    const body = await res.json();
    return Array.isArray(body.documents) ? body.documents : null;
  } catch {
    return null;
  }
}

/** The same list where a failed read may pass for an empty library. */
export const listStoredDocuments = async (): Promise<StoredDocumentMeta[]> => (await fetchDocuments()) ?? [];

/** Renames a stored document. Returns null if it is no longer there. */
export async function renameStoredDocument(id: string, title: string): Promise<StoredDocumentMeta | null> {
  try {
    const res = await fetch(`/api/documents/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title })
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

/**
 * URL for the original uploaded file.
 *
 * `inline` is what the PDF workspace loads: it makes the server send the file with its real
 * content type instead of as a download, which is what PDF.js needs to render the actual pages.
 */
/** One hit from the library-wide search: a document, or a mark inside one. */
export interface SearchHit {
  kind: 'document' | 'mark';
  /** The document's id, whichever kind this is. */
  id: string;
  title: string;
  format: string;
  snippet: string;
  matches: number;
  annotationId?: string;
  page?: number;
  themeId?: string | null;
  themeName?: string;
  themeColor?: string;
  isTerminology?: boolean;
}

/**
 * Searches every stored document — its text, and the marks in it.
 *
 * Server-side because the browser holds only metadata: document bodies and annotations live on
 * disk and are fetched per document, so a search done in the renderer could only ever cover
 * whatever happened to be open.
 */
export async function searchLibrary(query: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (!q) return [];
  try {
    const res = await fetch(`/api/documents/search?q=${encodeURIComponent(q)}`);
    if (!res.ok) return [];
    const body = await res.json();
    return Array.isArray(body.results) ? body.results : [];
  } catch {
    return [];
  }
}

export interface GeminiConfig {
  configured: boolean;
  /** 'settings' when set from inside the app, 'environment' when it came from GEMINI_API_KEY. */
  source: 'settings' | 'environment' | null;
  model: string;
}

/** Whether analysis is ready, and which model it will use. Never returns the key itself. */
export async function fetchGeminiConfig(): Promise<GeminiConfig | null> {
  try {
    const res = await fetch('/api/gemini-config');
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Stores the key and model on this machine. An empty key clears it. */
export async function saveGeminiConfig(update: {
  apiKey?: string;
  model?: string;
}): Promise<GeminiConfig | null> {
  try {
    const res = await fetch('/api/gemini-config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(update)
    });
    if (!res.ok) return null;
    const body = await res.json();
    return { configured: Boolean(body.configured), source: 'settings', model: body.model };
  } catch {
    return null;
  }
}

export function originalDocumentUrl(id: string, disposition: 'inline' | 'attachment' = 'attachment'): string {
  return `/api/documents/${id}/original${disposition === 'inline' ? '?disposition=inline' : ''}`;
}

export interface StoredAnnotationSet {
  annotations: Annotation[];
}

/**
 * Reads a document's marks, or null if they could not be read.
 *
 * The null matters more than it looks. This used to answer a failed request with an empty set,
 * which is indistinguishable from a book nobody has marked yet — so the workspace would open
 * showing nothing, decide it was loaded, and write that emptiness straight back over the marks
 * still on disk. A request that fails while the server is still starting is enough to do it.
 * Failure and emptiness are different answers and callers must be able to tell them apart.
 */
export async function fetchAnnotations(id: string, signal?: AbortSignal): Promise<StoredAnnotationSet | null> {
  try {
    const res = await fetch(`/api/documents/${id}/annotations`, { signal });
    if (!res.ok) return null;
    const body = await res.json();
    return { annotations: Array.isArray(body.annotations) ? body.annotations : [] };
  } catch {
    return null;
  }
}

/**
 * Writes the document's complete annotation set to disk, replacing what was there.
 *
 * The client holds the authoritative set and re-sends all of it after each edit. That is a
 * little wasteful per keystroke — which is why callers debounce — but it removes any chance of
 * the on-disk set drifting out of sync with what the reader can see.
 */
export function saveAnnotations(id: string, annotations: Annotation[]): Promise<boolean> {
  const save = putAnnotations(id, annotations);
  saving.set(id, save);
  void save.then(() => saving.get(id) === save && saving.delete(id));
  return save;
}

const saving = new Map<string, Promise<boolean>>();

/** Resolves when no save of this document's marks is under way. */
export async function savesSettled(id: string): Promise<void> {
  while (saving.has(id)) await saving.get(id);
}

async function putAnnotations(id: string, annotations: Annotation[]): Promise<boolean> {
  try {
    const res = await fetch(`/api/documents/${id}/annotations`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ annotations })
    });
    return res.ok;
  } catch {
    return false;
  }
}

export type PageInsertPlacement = 'before' | 'after' | 'both-ends';
export type PageInsertHeight = 'full' | 'header' | 'notes';

export interface PageInsertResult {
  /** 1-based page numbers the new blank page(s) landed at, in the NEW numbering. */
  insertedPages: number[];
  pageCount: number;
}

/**
 * Inserts a real blank page into this document's own stored PDF, relative to `anchorPage`
 * (ignored for `'both-ends'`, which adds one at the very start and one at the very end). Existing
 * annotations are renumbered server-side to match — see server.ts's handler for exactly how.
 *
 * Returns null on failure (a non-PDF document, a missing file, or a malformed PDF).
 */
export async function insertPage(
  id: string,
  placement: PageInsertPlacement,
  height: PageInsertHeight,
  anchorPage: number
): Promise<PageInsertResult | null> {
  try {
    const res = await fetch(`/api/documents/${id}/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ placement, height, anchorPage })
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

/**
 * Removes one page — inserted or original — from this document's own stored PDF, discarding any
 * annotation on it and shifting every later page down by one. Returns null on failure (the last
 * remaining page, an out-of-range page number, or a non-PDF document).
 */
export async function deletePage(id: string, pageNumber: number): Promise<{ pageCount: number } | null> {
  try {
    const res = await fetch(`/api/documents/${id}/pages/${pageNumber}`, { method: 'DELETE' });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

/** Where the reader left off in a document's PDF workspace — zoom, page, single/spread view. */
/** Pages in view: one, a two-page spread, or a grid of four (2×2) or six (3×2) when zoomed out. */
export type PdfViewMode = 'single' | 'spread' | 'grid4' | 'grid6';
export const PDF_VIEW_MODES: readonly PdfViewMode[] = ['single', 'spread', 'grid4', 'grid6'];

export interface ReadingState {
  scale: number;
  page: number;
  viewMode: PdfViewMode;
}

/**
 * The reader's last position in this document, null if it has never been opened in the PDF
 * workspace, undefined if the library could not be asked. Kept on the server rather than in localStorage — see `ReadingState`'s definition on
 * the server side (server.ts) for why that matters for the desktop build specifically.
 */
export async function fetchReadingState(id: string): Promise<ReadingState | null | undefined> {
  try {
    const res = await fetch(`/api/documents/${id}/reading-state`);
    if (!res.ok) return undefined;
    const body = await res.json();
    return body.readingState ?? null;
  } catch {
    return undefined;
  }
}

/** The same, asked again after each wait (ms) while the library does not answer. */
export async function retryReadingState(id: string, closed: () => boolean, waits = [300, 1000, 3000, 6000]): Promise<ReadingState | null | undefined> {
  let state = await fetchReadingState(id);
  for (const wait of waits) {
    if (state !== undefined || closed()) break;
    await new Promise((r) => setTimeout(r, wait));
    state = await fetchReadingState(id);
  }
  return state;
}

export async function saveReadingState(id: string, readingState: ReadingState): Promise<boolean> {
  try {
    const res = await fetch(`/api/documents/${id}/reading-state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ readingState })
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Saves one reading-progress report (see `useReadingProgress`, which debounces these). */
export async function saveReadingProgress(id: string, report: { position: number; total: number }): Promise<boolean> {
  try {
    const res = await fetch(`/api/documents/${id}/progress`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report)
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Deletes a document from this device permanently — its record, its original file and its
 * annotations. There is no undo, which is why the library panel confirms first.
 */
export async function deleteStoredDocument(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/documents/${id}`, { method: 'DELETE' });
    if (!res.ok) return false;
    const body = await res.json();
    return Boolean(body.deleted);
  } catch {
    return false;
  }
}

/** Where documents are being written, so the library can show the user the real folder. */
export async function fetchStorageInfo(): Promise<StorageInfo | null> {
  try {
    const res = await fetch('/api/storage');
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

/**
 * The reader's saved preferences (name, theme colours, palettes, typography, dark mode), or null
 * if none have been saved yet. This is the durable copy — see `saveRemoteSettings` for why it
 * exists alongside localStorage rather than instead of it.
 */
/**
 * Reads the durable settings, distinguishing "nothing saved yet" from "could not read".
 *
 * It used to answer both with `null`, and the caller treats `null` as a first launch — so a
 * settings request that failed because the embedded server had not finished starting looked
 * exactly like a fresh install. The app then held whatever localStorage had (nothing, on a new
 * machine: a different port is a different origin), and the next settings change wrote those
 * defaults over the real ones. One failed request at startup was enough to replace a reader's
 * themes with the stock three.
 */
export async function fetchRemoteSettings(): Promise<
  { ok: true; settings: Record<string, unknown> | null } | { ok: false }
> {
  try {
    const res = await fetch('/api/settings');
    if (!res.ok) return { ok: false };
    const body = await res.json();
    return { ok: true, settings: body.settings ?? null };
  } catch {
    return { ok: false };
  }
}

/**
 * Writes the reader's preferences to disk, alongside the document library rather than only to
 * the browser's localStorage. The desktop build's embedded server binds to a fresh random port
 * every launch (see server.ts's PORT=0 comment), and a different port is a different origin to
 * the browser — so localStorage alone would quietly reset every restart and every auto-update.
 * This file lives in the OS per-user application-data directory instead, which survives both.
 */
export async function saveRemoteSettings(settings: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings })
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Result of asking the desktop shell to change where documents are stored. */
export interface StorageChangeResult {
  changed: boolean;
  path?: string;
  /** How many files were copied across, when the user chose to move their library. */
  moved?: number;
  error?: string;
}

export interface AppInfo {
  version: string;
  platform: string;
  electron: string;
  defaultStorageDir: string;
}

/** Progress of the current auto-update check, download or install. */
export type UpdateStatus =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available'; version: string }
  | { state: 'not-available' }
  | { state: 'downloading'; percent: number }
  | { state: 'downloaded'; version: string }
  | { state: 'error'; message: string };

/**
 * The desktop bridge exposed by `electron/preload.cjs`, or null when not running in the desktop
 * app. Settings uses its absence to hide controls that only the shell can perform — picking a
 * folder needs a native dialog, which a page cannot open.
 */
export interface DesktopBridge {
  isDesktop: boolean;
  getStorageDir(): Promise<string>;
  revealStorageDir(): Promise<void>;
  chooseStorageDir(): Promise<StorageChangeResult>;
  resetStorageDir(): Promise<StorageChangeResult>;
  getAppInfo(): Promise<AppInfo>;
  checkForUpdates(): Promise<void>;
  /** False when the reader kept the app open because marks are not saved. */
  quitAndInstallUpdate(): Promise<boolean>;
  getAutoUpdatePreference(): Promise<boolean>;
  setAutoUpdatePreference(enabled: boolean): Promise<void>;
  onUpdateStatus(callback: (status: UpdateStatus) => void): () => void;
  getDismissedUpdate(): Promise<string | null>;
  setDismissedUpdate(version: string): Promise<void>;
  /** Optional: absent on a shell older than 2.5.0. */
  getAiEnabled?(): Promise<boolean>;
  setAiEnabled?(enabled: boolean): Promise<boolean>;
  /** Optional: absent on a shell older than 2.6.0. */
  getTutorialSeen?(): Promise<boolean>;
  setTutorialSeen?(seen: boolean): Promise<boolean>;
  /** Optional: absent on a shell older than 2.7.0. */
  getFeedbackPrompt?(): Promise<{ sessions: number; due: boolean }>;
  setFeedbackPrompt?(answer: FeedbackAnswer): Promise<boolean>;
}

export type FeedbackAnswer = 'sent' | 'later' | 'never';

export function desktopBridge(): DesktopBridge | null {
  return (window as unknown as { marginaliaDesktop?: DesktopBridge }).marginaliaDesktop ?? null;
}

/**
 * Whether AI features are turned on (Settings opt-in, off by default, kept in the desktop shell's
 * config.json). False outside the desktop app or if the shell cannot answer. While false, show
 * no AI UI: the server refuses every AI route anyway (403 `{ aiDisabled: true }`).
 */
export async function getAiEnabled(): Promise<boolean> {
  try {
    return (await desktopBridge()?.getAiEnabled?.()) === true;
  } catch {
    return false;
  }
}

/** Turns AI features on or off. Resolves with the value actually saved (false if saving failed). */
export async function setAiEnabled(on: boolean): Promise<boolean> {
  try {
    return (await desktopBridge()?.setAiEnabled?.(on === true)) === true;
  } catch {
    return false;
  }
}

/**
 * Whether the first-run tutorial has been finished or skipped (desktop shell's config.json).
 * True when the shell cannot answer (no shell, an older shell, an error), so a returning reader
 * is never shown it again because of a hiccup.
 */
export async function getTutorialSeen(): Promise<boolean> {
  try {
    const bridge = desktopBridge();
    if (!bridge?.getTutorialSeen) return true;
    return (await bridge.getTutorialSeen()) === true;
  } catch {
    return true;
  }
}

/** Records the tutorial as seen (or not). Resolves with the value actually saved (false without a shell). */
export async function setTutorialSeen(seen: boolean): Promise<boolean> {
  try {
    return (await desktopBridge()?.setTutorialSeen?.(seen === true)) === true;
  } catch {
    return false;
  }
}

/** One rotating backup of a document's marks (up to 5, at least 10 minutes apart, plus close checkpoints). */
export interface MarkBackup {
  id: string;
  savedAt: string;
  markCount: number;
}

/** This document's mark backups, newest first; null when they could not be read. */
export async function fetchMarkBackups(id: string): Promise<MarkBackup[] | null> {
  try {
    const res = await fetch(`/api/documents/${id}/backups`);
    if (!res.ok) return null;
    const body = await res.json();
    return Array.isArray(body.backups) ? body.backups : null;
  } catch {
    return null;
  }
}

/**
 * Restores a backup; the set that was live becomes a backup first, so this can be undone the same way.
 * Answers the restored marks (load them as the new state and reset undo history), or null on failure.
 * Flush and pause pending autosaves first, or a debounced save could write the old set back.
 */
export async function restoreMarkBackup(id: string, backupId: string): Promise<Annotation[] | null> {
  try {
    const res = await fetch(`/api/documents/${id}/backups/${backupId}/restore`, { method: 'POST' });
    if (!res.ok) return null;
    const body = await res.json();
    return Array.isArray(body.annotations) ? body.annotations : null;
  } catch {
    return null;
  }
}

/**
 * Call when the reader closes or leaves a document, after its pending saves are flushed: the
 * server keeps a mark backup if the marks changed since the newest one (saves inside the
 * 10-minute window make none). `keepalive`, so it still lands while the page is going away.
 * True when a backup was kept; never throws.
 */
export async function checkpointMarkBackup(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/documents/${id}/backups/checkpoint`, { method: 'POST', keepalive: true });
    if (!res.ok) return false;
    return (await res.json()).kept === true;
  } catch {
    return false;
  }
}

// ── 2.7.0: feedback prompt, motif tracing, class packs, right-to-left PDF export ──

/**
 * Whether to offer the occasional "Send feedback" prompt (from the 5th launch, again 15 launches
 * after a "Later", never after "Don't ask again" or once sent). False without a desktop shell.
 */
export async function getFeedbackDue(): Promise<boolean> {
  try {
    return (await desktopBridge()?.getFeedbackPrompt?.())?.due === true;
  } catch {
    return false;
  }
}

/** Records the reader's answer to the prompt (or that they sent feedback from the sidebar). */
export async function answerFeedbackPrompt(answer: FeedbackAnswer): Promise<void> {
  try {
    await desktopBridge()?.setFeedbackPrompt?.(answer);
  } catch {
    /* the prompt simply comes back */
  }
}

export interface MotifTraceResponse {
  results: import('./motifTrace').MotifDocResult[];
  total: number;
  truncated: boolean;
}

/** Every passage across My Collections where the motif's words appear. Null on failure. */
export async function traceMotif(terms: string[], docIds?: string[]): Promise<MotifTraceResponse | { error: string }> {
  try {
    const res = await fetch('/api/motifs/trace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ terms, ...(docIds ? { docIds } : {}) })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { error: typeof body.error === 'string' ? body.error : 'The motif could not be traced.' };
    return body as MotifTraceResponse;
  } catch {
    return { error: 'The motif could not be traced.' };
  }
}

/** The class pack for a document, as text to save. Null on failure. */
export async function fetchClassPack(id: string, teacher: string, message: string): Promise<string | null> {
  try {
    const q = new URLSearchParams({ teacher, ...(message.trim() ? { message } : {}) });
    const res = await fetch(`/api/documents/${encodeURIComponent(id)}/class-pack?${q}`);
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

export interface OpenedClassPack {
  meta: StoredDocumentMeta;
  themes: { id: string; name: string; color: string }[];
  teacher: string;
  message: string | null;
  marks: number;
}

/** Opens a class pack file as a new document in My Collections. */
export async function openClassPack(fileText: string): Promise<OpenedClassPack | { error: string }> {
  let body: unknown;
  try {
    body = JSON.parse(fileText);
  } catch {
    return { error: 'This file is not a Marginalia class pack.' };
  }
  try {
    const res = await fetch('/api/class-packs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) return { error: typeof out.error === 'string' ? out.error : 'This class pack could not be opened.' };
    return out as OpenedClassPack;
  } catch {
    return { error: 'This class pack could not be opened.' };
  }
}

// ── Folders: groups of books on the shelf. A book's own `folderId` says which one it is in. ──

export interface DocumentFolder {
  id: string;
  name: string;
  createdAt: string;
}

/** The reader's folders, oldest first; null when they could not be read (which is not "no folders"). */
export async function fetchFolders(): Promise<DocumentFolder[] | null> {
  try {
    const res = await fetch('/api/folders');
    if (!res.ok) return null;
    const body = await res.json();
    return Array.isArray(body.folders) ? body.folders : null;
  } catch {
    return null;
  }
}

async function saveFolderName(url: string, method: 'POST' | 'PATCH', name: string): Promise<DocumentFolder | { error: string }> {
  const failed = 'The folder could not be saved on this device.';
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { error: typeof body.error === 'string' ? body.error : failed };
    return typeof body.id === 'string' ? body : { error: failed };
  } catch {
    return { error: failed };
  }
}

/** Makes a folder. `error` is ready to show: an empty name, one over 60 characters, or one already in use. */
export const createFolder = (name: string) => saveFolderName('/api/folders', 'POST', name);

/** Renames a folder; its books and its place stay. Same errors as `createFolder`. */
export const renameFolder = (id: string, name: string) => saveFolderName(`/api/folders/${id}`, 'PATCH', name);

/** Deletes a folder. Its books go back to the loose shelf, untouched; `restoreFolder` undoes it. */
export async function deleteFolder(id: string): Promise<boolean> {
  try {
    return (await fetch(`/api/folders/${id}`, { method: 'DELETE' })).ok;
  } catch {
    return false;
  }
}

/**
 * Undo for `deleteFolder`: the folder comes back in its place with its books, except any filed in
 * another folder since. It works for at least a day; after that the folder is erased the next time
 * any folder is deleted. Reload the documents afterwards. Null on failure.
 */
export async function restoreFolder(id: string): Promise<DocumentFolder | null> {
  try {
    const res = await fetch(`/api/folders/${id}/restore`, { method: 'POST' });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** Puts a document in a folder, or back on the loose shelf (null). Null when the document or folder is gone. */
export async function moveDocumentToFolder(id: string, folderId: string | null): Promise<StoredDocumentMeta | null> {
  try {
    const res = await fetch(`/api/documents/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderId })
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}
