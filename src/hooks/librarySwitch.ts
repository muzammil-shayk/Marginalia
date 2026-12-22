/**
 * Changing the library folder without carrying anything of the old library into the new one.
 *
 * The window holds the settings and sends them whole, and saves on a delay. Both are wrong once the
 * main process has opened another folder: the next change would write the old library's themes and
 * motifs over the new one's. So what waits is saved first, saving stops while the folder changes, and
 * the settings are read again before anything is saved there.
 */

import type { DebouncedSaver } from './debouncedSaver';
import { cancelAllPending, flushAllPending } from './unloadFlush';

const READS = 20;
const READ_AGAIN_MS = 750;

/** For the reader, at launch and after a change of folder. */
export const UNREAD_NOTICE =
  'The settings in your library folder could not be read. Restart Marginalia before you change a setting: until then, settings are not saved.';

type SettingsRead<S> = { ok: true; settings: S | null } | { ok: false };

/** Reads the settings, trying again for about 15 seconds. Nothing may be saved before a read that worked. */
export async function readSettings<S>(
  read: () => Promise<SettingsRead<S>>,
  {
    wait = (ms) => new Promise((done) => setTimeout(done, ms)),
    stopped = () => false
  }: { wait?: (ms: number) => Promise<unknown>; stopped?: () => boolean } = {}
): Promise<SettingsRead<S>> {
  let found = await read();
  for (let reads = 1; !found.ok && reads < READS && !stopped(); reads++) {
    await wait(READ_AGAIN_MS);
    if (stopped()) break;
    found = await read();
  }
  return found;
}

export interface SwitchResult {
  changed: boolean;
  /** 'unsaved': what was waiting could not be saved, so the folder was not changed. */
  error?: string;
  /** The folder changed but its settings could not be read: saving stays off. */
  settingsUnread?: boolean;
}

/** The line for the reader when the library's settings file was damaged and set aside; else null. */
export async function keptCopyNotice(): Promise<string | null> {
  try {
    const { keptCopy } = (await (await fetch('/api/settings')).json()) as { keptCopy?: string };
    return keptCopy
      ? `The settings file in your library folder was damaged and could not be used. It is kept in that folder as ${keptCopy}.`
      : null;
  } catch {
    return null;
  }
}

/** Shown when the folder switched but main could not write it to config.json. */
const SAVE_FAILED_NOTICE =
  'Folder changed for this session, but the setting could not be saved; it will reset after restart.';
const UNSAVED_NOTICE =
  'Your last changes could not be saved in the current folder, so it was not changed. Press the button again to change it without them.';
const RUNNING_NOTICE = 'The folder is already being changed. Wait for that to finish, then try again.';
const THREW_NOTICE = 'Something went wrong while changing the folder. The folder shown above is the one in use.';

/** What Settings says after a change of folder, and whether to read the shown folder again. */
export async function folderNotice<R extends SwitchResult>(
  change: () => Promise<R>,
  done: (result: R) => string
): Promise<{ text: string | null; warn: boolean; reread: boolean }> {
  let result: R;
  try {
    result = await change();
  } catch (error) {
    console.error('Changing the library folder failed:', error);
    return { text: THREW_NOTICE, warn: true, reread: true };
  }
  if (!result.changed) {
    const text = result.error === 'unsaved' ? UNSAVED_NOTICE : result.error === 'move-running' ? RUNNING_NOTICE : null;
    return { text, warn: text !== null, reread: false };
  }
  const saveFailed = result.error === 'config-save-failed';
  const text = [saveFailed ? SAVE_FAILED_NOTICE : done(result), result.settingsUnread && UNREAD_NOTICE].filter(Boolean).join(' ');
  return { text, warn: saveFailed || Boolean(result.settingsUnread), reread: true };
}

export async function switchLibrary<S, R extends SwitchResult>(opts: {
  settings: DebouncedSaver<S>;
  /** Asks the main process to change the folder. */
  change: () => Promise<R>;
  /** Lets go of the old library's open book and Undo. Runs as soon as the folder has changed. */
  closeOld: () => void;
  read: () => Promise<SettingsRead<S>>;
  /** Replaces the window's settings; null when the new folder has none, and the current ones stay. */
  adopt: (settings: S | null) => void;
  /** Change the folder although something could not be saved; it is then dropped. */
  evenUnsaved?: boolean;
  wait?: (ms: number) => Promise<unknown>;
}): Promise<R | SwitchResult> {
  const { settings } = opts;
  const saved = await Promise.all([settings.flush(), flushAllPending()]);
  if (!saved.every(Boolean) && !opts.evenUnsaved) return { changed: false, error: 'unsaved' };

  // Already off after a switch whose settings could not be read; a refused one must not turn it on.
  const wasOff = settings.paused();
  settings.pause();
  // No answer does not mean no change: only a read tells which settings belong to the folder now.
  const outcome = await opts.change().then(
    (result) => ({ result }),
    (error: unknown) => ({ error })
  );
  if ('result' in outcome && !outcome.result.changed) {
    if (!wasOff) {
      settings.resume();
      const held = settings.pending();
      if (held) settings.schedule(held.value);
    }
    return outcome.result;
  }

  cancelAllPending();
  opts.closeOld();
  const found = await readSettings(opts.read, { wait: opts.wait });
  if (found.ok) {
    settings.cancel();
    opts.adopt(found.settings);
    settings.resume();
  }
  if ('error' in outcome) throw outcome.error;
  return found.ok ? outcome.result : { ...outcome.result, settingsUnread: true };
}
