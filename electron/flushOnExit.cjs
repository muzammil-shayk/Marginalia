/**
 * Lets the renderer finish its pending (debounced) saves before a window closes or the app quits.
 *
 * Protocol (renderer side in preload.cjs `onFlushPendingSaves`): main sends
 * `marginalia:flush-pending-saves` with a request id; the renderer runs its flush and answers
 * `marginalia:flush-pending-saves-done` with (requestId, ok); ok is false when marks could not be
 * saved. Main waits at most `timeoutMs`, so a hung renderer can delay quitting but never block it.
 * When the marks are not known to be saved, main asks the reader before it closes.
 */

const REQUEST = 'marginalia:flush-pending-saves';
const DONE = 'marginalia:flush-pending-saves-done';
const READY = 'marginalia:flush-ready';
let nextRequestId = 1;

/** Windows whose page has opened far enough to hold anything to save. */
const openPages = new WeakSet();
function noteOpenPages(ipcMain) {
  ipcMain.on(READY, (event) => openPages.add(event.sender));
}

/**
 * Resolves with the renderer's answer, or false when none comes in time. True as well for a window
 * that is gone, crashed or never opened its page: staying open could save nothing there.
 */
function requestFlush(webContents, ipcMain, timeoutMs = 3000) {
  const isEmpty = () => !webContents || webContents.isDestroyed() || webContents.isCrashed() || !openPages.has(webContents);
  if (isEmpty()) return Promise.resolve(true);
  const requestId = nextRequestId++;
  return new Promise((resolve) => {
    const finish = (ok) => {
      clearTimeout(timer);
      ipcMain.removeListener(DONE, onDone);
      resolve(ok);
    };
    const onDone = (_event, id, ok) => {
      if (id === requestId) finish(ok === true);
    };
    const timer = setTimeout(() => finish(isEmpty()), timeoutMs);
    ipcMain.on(DONE, onDone);
    try {
      webContents.send(REQUEST, requestId);
    } catch {
      finish(false);
    }
  });
}

/**
 * A `close` / `before-quit` handler that holds the first event, flushes once, then calls
 * `proceed` (which closes or quits again). Every event after that passes untouched, so the
 * repeated close/quit cannot loop. Events arriving mid-flush are held and dropped.
 * `skip()` true lets an event through untouched: a window close that is part of a quit which has
 * already flushed must not be prevented, or it cancels the quit (Cmd+Q on macOS left the app alive).
 * When the flush did not save everything, `mayClose` decides; false leaves the app open and the
 * guard as it was, so the next close or quit flushes again.
 */
function createExitGuard(flush, skip = () => false, mayClose = async () => true) {
  let state = 'idle';
  return (event, proceed) => {
    if (state === 'done' || skip()) return;
    event.preventDefault();
    if (state === 'flushing') return;
    state = 'flushing';
    let flushing;
    try {
      flushing = Promise.resolve(flush());
    } catch {
      flushing = Promise.resolve(false);
    }
    flushing
      .catch(() => false)
      .then((saved) => saved || mayClose())
      .then((leaving) => {
        state = leaving ? 'done' : 'idle';
        if (leaving) proceed();
      });
  };
}

/**
 * Asks whether to close although marks are not saved; resolves true to close. One question at a
 * time: a quit while a window close is being asked about shares its answer. A dialog that cannot be
 * shown must not keep the app open.
 */
function createCloseQuestion(dialog, getWindow) {
  const ask = async () => {
    try {
      const win = getWindow();
      if (!win) return true; // Closed meanwhile.
      if (win.isMinimized()) win.restore();
      win.show();
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning',
        message: 'Your latest marks are not saved. Close anyway?',
        buttons: ['Keep open', 'Close anyway'],
        defaultId: 0,
        cancelId: 0,
        noLink: true // Plain buttons on Windows, not large command links.
      });
      return response === 1;
    } catch (err) {
      console.error('[quit] could not ask about unsaved marks', err);
      return true;
    }
  };
  let asking = null;
  return () => (asking ??= ask().finally(() => (asking = null)));
}

/**
 * Runs the exit flush, then `checkpoint` (keep a mark backup of every document whose changes the
 * 10-minute backup window skipped), whatever the flush answered. The checkpoint is bounded by
 * `timeoutMs` and its errors are swallowed, so it can never block a close or quit. Answers the
 * flush result.
 */
async function flushThenCheckpoint(flush, checkpoint, timeoutMs = 2000) {
  let ok = false;
  try {
    ok = await flush();
  } catch {
    ok = false;
  }
  let timer;
  try {
    await Promise.race([
      Promise.resolve().then(checkpoint),
      new Promise((resolve) => (timer = setTimeout(resolve, timeoutMs)))
    ]);
  } catch {
    /* a failed checkpoint must not stop the exit */
  } finally {
    clearTimeout(timer);
  }
  return ok;
}
module.exports = { noteOpenPages, requestFlush, createExitGuard, createCloseQuestion, flushThenCheckpoint };
