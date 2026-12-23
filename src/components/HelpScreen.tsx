import React, { lazy, Suspense } from 'react';

// Lazy, so the demos stay out of the app's first load (My Collections loads the same file near its foot).
const HelpCards = lazy<React.FC>(() =>
  import('./help/HelpCards')
    .then((m) => ({ default: m.HelpCards }))
    .catch(() => ({ default: () => <p role="alert">The tutorials could not be opened. Close Marginalia and open it again.</p> }))
);

/** Help: a live demo of each feature, and the keyboard shortcuts. The first-launch tour links here. */
export const HelpScreen: React.FC = () => (
  <main className="screen" tabIndex={-1}>
    <div className="page-col">
      <header className="app-drag page-head">
        <div>
          <h1 className="title-hand">Help</h1>
          <p className="mt-1 text-[15px] text-[var(--text-2)]">A short demo of every feature, and all the keyboard shortcuts.</p>
        </div>
      </header>
      <Suspense
        fallback={
          <p role="status" className="text-[var(--muted)]">
            Opening the tutorials…
          </p>
        }
      >
        <HelpCards />
      </Suspense>
    </div>
  </main>
);
