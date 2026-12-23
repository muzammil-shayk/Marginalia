/**
 * Saves pending autosaves when the window goes away (close, reload, quit).
 *
 * Every autosave registers its saver here. On `beforeunload`, pending values are sent as
 * `keepalive` PUTs to the same endpoints the normal saves use: a keepalive request outlives the
 * page. Chromium caps in-flight keepalive bodies at 64 KiB per page, so when the pending saves
 * are bigger than that the unload is cancelled once (Electron cancels silently, no dialog) and
 * those that do not fit run as ordinary requests; the next close/reload/quit then finds nothing pending.
 * Only the first such unload is cancelled: if those saves fail, later unloads go through (best
 * effort keepalive). Electron's main process also ignores renderer unload cancels altogether
 * (`will-prevent-unload` in main.cjs) and flushes over IPC before closing instead.
 *
 * `flushForExit` answers the main process's "flush before quit" request.
 */

import { DebouncedSaver } from './debouncedSaver';

export interface UnloadRequest {
  url: string;
  body: string;
}

interface Entry {
  saver: DebouncedSaver<unknown>;
  toRequest: (value: unknown) => UnloadRequest;
  /** Sent after everything else, so that it never takes the room a mark save needs. */
  last: boolean;
  /** The document whose marks these are; undefined for settings and reading positions. */
  marksOf?: string;
}

/** Under Chromium's 64 KiB keepalive cap, with room for headers. */
const KEEPALIVE_BUDGET_BYTES = 60_000;

/** Settings bigger than this are not left waiting: they could not go out beside the marks on unload. */
const SETTINGS_WAIT_BYTES = 30_000;

const entries = new Set<Entry>();
/** The unload is cancelled at most once per page lifetime, so a save that keeps failing cannot block closing. */
let cancelledOnce = false;

const bytesOf = (body: string) => new TextEncoder().encode(body).length;

export function registerUnloadFlush<T>(
  saver: DebouncedSaver<T>,
  toRequest: (value: T) => UnloadRequest,
  { last = false, marksOf }: { last?: boolean; marksOf?: string } = {}
): () => void {
  const entry = { saver, toRequest, last, marksOf } as unknown as Entry;
  entries.add(entry);
  return () => {
    entries.delete(entry);
  };
}

export function registerMarksSaver<T>(docId: string, saver: DebouncedSaver<T>): () => void {
  const toRequest = (annotations: T) => ({ url: `/api/documents/${docId}/annotations`, body: JSON.stringify({ annotations }) });
  return registerUnloadFlush(saver, toRequest, { marksOf: docId });
}

const settingsRequest = (settings: unknown): UnloadRequest => ({ url: '/api/settings', body: JSON.stringify({ settings }) });

export function registerSettingsSaver<S>(saver: DebouncedSaver<S>): () => void {
  return registerUnloadFlush(saver, settingsRequest, { last: true });
}

/** `read`: whether the stored settings have been read; nothing may be written over them before. */
export function scheduleSettings<S>(saver: DebouncedSaver<S>, settings: S, read: boolean): void {
  if (!read) return;
  saver.schedule(settings);
  if (bytesOf(settingsRequest(settings).body) > SETTINGS_WAIT_BYTES) void saver.flush();
}

const flushEach = () => Promise.all([...entries].map(async (e) => ({ ...e, saved: await e.saver.flush() })));

export async function flushAllPending(): Promise<boolean> {
  return (await flushEach()).every((e) => e.saved);
}

/** Saves everything pending; false when marks remain unsaved, for which the main process asks before it closes. */
export async function flushForExit(): Promise<boolean> {
  return (await flushEach()).every((e) => e.saved || !e.marksOf);
}

/** For the reader, when marks could not be saved where no Saved tick shows it. */
export const MARKS_UNSAVED_NOTICE =
  'Your latest marks could not be saved to disk. Marginalia keeps them while it stays open, and tries again when you open that document again or change a mark in it.';

/** Closed documents whose last marks are not saved yet. Those are the newest there are of that document. */
const left = new Map<string, { saver: DebouncedSaver<unknown>; unregister: () => void }>();
let tellUnsaved = () => {};

/** `tell` runs each time the reader must hear `MARKS_UNSAVED_NOTICE`. */
export function onMarksUnsaved(tell: () => void): () => void {
  tellUnsaved = tell;
  return () => {
    if (tellUnsaved === tell) tellUnsaved = () => {};
  };
}

export const reportMarksUnsaved = () => tellUnsaved();

/**
 * Closing a document: saves its marks if any wait. While that fails they stay registered, for the
 * flush on quit, and `takeKept` gives them to the next visit.
 */
export async function leaveDocument<T>(docId: string, saver: DebouncedSaver<T>, unregister: () => void): Promise<boolean> {
  // Paused: marks with page numbers from before a page change, which must never be written.
  if (saver.paused()) {
    unregister();
    return false;
  }
  const visit = { saver: saver as DebouncedSaver<unknown>, unregister };
  // One already there: this visit closed before it was given those marks, so it has none to save.
  if (!left.has(docId)) left.set(docId, visit);
  const saved = await saver.flush();
  if (saved) unregister();
  // Not there any more: the document was deleted meanwhile.
  if (left.get(docId) === visit) {
    if (saved) left.delete(docId);
    else reportMarksUnsaved();
  }
  return saved;
}

/**
 * Before a document's marks are read. Its last visit's marks are tried once more; while they still
 * cannot be saved they are what this visit starts from, instead of the older ones on disk: they move
 * to `into`, so that only one saver writes this document. Null when the disk has the newest marks.
 * `open`: whether this visit still is; if not, the marks stay in line for the next one.
 */
export async function takeKept<T>(docId: string, into: DebouncedSaver<T>, open: () => boolean): Promise<{ annotations: T } | null> {
  for (let kept = left.get(docId); kept; kept = left.get(docId)) {
    const saved = await kept.saver.flush();
    const marks = kept.saver.pending() as { value: T } | null;
    if (!saved && !open()) return null;
    if (!saved && !marks) continue; // Another flush (a quit) is trying them again.
    left.delete(docId);
    kept.unregister();
    if (!marks) return null;
    kept.saver.cancel();
    into.schedule(marks.value);
    return { annotations: marks.value };
  }
  return null;
}

/** For a deleted document: its marks have nowhere to go, whether it is still open or was closed. */
export function forgetMarks(docId: string): void {
  for (const entry of entries) {
    if (entry.marksOf === docId) entry.saver.cancel();
  }
  left.get(docId)?.unregister();
  left.delete(docId);
}

/** Drops what is pending: it belongs to a library that is no longer open. */
export function cancelAllPending(): void {
  entries.forEach((e) => e.saver.cancel());
}

function keepaliveSend({ url, body }: UnloadRequest): void {
  void fetch(url, {
    method: 'PUT',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body
  }).catch(() => {});
}

/** Returns true when it cancelled the unload to finish saving first. */
export function handleBeforeUnload(
  event: { preventDefault(): void; returnValue?: unknown },
  send: (request: UnloadRequest) => void = keepaliveSend
): boolean {
  // A paused saver holds marks that must not be written (pre-renumbering), so it is skipped.
  const due = [...entries]
    .filter((e) => e.saver.pending() && !e.saver.paused())
    .sort((a, b) => Number(a.last) - Number(b.last));
  let bytes = 0;
  const tooBig: { entry: Entry; request: UnloadRequest }[] = [];
  for (const entry of due) {
    const request = entry.toRequest(entry.saver.pending()!.value);
    const size = bytesOf(request.body);
    if (bytes + size > KEEPALIVE_BUDGET_BYTES) {
      tooBig.push({ entry, request });
      continue;
    }
    bytes += size;
    send(request);
    entry.saver.cancel();
  }
  if (tooBig.length === 0) return false;
  if (!cancelledOnce) {
    cancelledOnce = true;
    event.preventDefault();
    event.returnValue = '';
    void flushAllPending();
    return true;
  }
  // Best effort: the browser may refuse these.
  for (const { entry, request } of tooBig) {
    send(request);
    entry.saver.cancel();
  }
  return false;
}
