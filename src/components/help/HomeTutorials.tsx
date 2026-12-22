/** The foot of My Collections: three of the tutorial cards in a deck, and the way to all of them. */
import React, { lazy, Suspense, useEffect, useState } from 'react';

export const HOME_IDS = ['highlight', 'links', 'collapse'];
/** Stands in for cards that could not be read, and gives back the height that was kept for them. */
const Missing: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <>
    <p className="home-cards-missing">The tutorials could not be shown here just now. They are all in Help.</p>
    {children}
  </>
);
// The shelf above must not go down with them.
const TutorialDeck = lazy<React.FC<{ ids: string[]; children?: React.ReactNode }>>(() =>
  import('./TutorialDeck').then((m) => ({ default: m.TutorialDeck })).catch(() => ({ default: Missing }))
);

export const HomeTutorials: React.FC<{ onSeeAll: () => void }> = ({ onSeeAll }) => {
  const [idle, setIdle] = useState(false);
  // Drawn when the page has gone quiet, not when it scrolls into view: that is while a book is in the air.
  useEffect(() => {
    const wait = requestIdleCallback(() => setIdle(true), { timeout: 2000 });
    return () => cancelIdleCallback(wait);
  }, []);
  return (
    <section className="home-tutorials" aria-labelledby="home-tutorials">
      <h2 id="home-tutorials" className="title-hand sec-title">
        Tutorials
      </h2>
      {/* The deck's own height is kept for it (measured), so the page does not grow under the reader. */}
      <div className="min-h-[770px] has-[.home-cards-missing]:min-h-0">
        {idle && (
          <Suspense>
            <TutorialDeck ids={HOME_IDS}>
              <button type="button" className="btn" onClick={onSeeAll}>
                See all tutorials
              </button>
            </TutorialDeck>
          </Suspense>
        )}
      </div>
    </section>
  );
};
