/**
 * Opens the app on a session, as if it had been left there. For the end-to-end checks.
 *
 * The session is put in place from a page of the same address that is not the app. The app saves its
 * own session 400 ms after it opens: set over a running app, a slow machine could let that save land
 * before the next page took over, and the checks then ran on the screen left before (Windows, Intel Mac).
 */
exports.openSession = async (win, base, session, { fresh = false } = {}) => {
  await win.loadURL(`${base}/api/settings`);
  await win.webContents.executeJavaScript(`${fresh ? 'localStorage.clear(); ' : ''}sessionStorage.setItem('marginalia_session', ${JSON.stringify(JSON.stringify(session))});`);
  await win.loadURL(base);
};
