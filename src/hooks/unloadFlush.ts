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
 * `flushAllPending` is also what a main-process "flush before quit" request should await.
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
  { last = false }: { last?: boolean } = {}
): () => void {
  const entry = { saver, toRequest, last } as unknown as Entry;
  entries.add(entry);
  return () => {
    entries.delete(entry);
  };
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

export async function flushAllPending(): Promise<boolean> {
  const results = await Promise.all([...entries].map((e) => e.saver.flush()));
  return results.every(Boolean);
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
