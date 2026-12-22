/** The foot of My Collections: three of the tutorial cards, and the way to all of them. */
import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';

export const HOME_IDS = ['highlight', 'links', 'collapse'];
/** Stands in for cards that could not be read, and gives back the height that was kept for them. */
const Missing: React.FC = () => <p className="home-cards-missing">The tutorials could not be shown here just now. They are all in Help.</p>;
// The shelf above must not go down with them.
const HelpCards = lazy<React.FC<{ ids: string[] }>>(() =>
  import('./HelpCards').then((m) => ({ default: m.HelpCards })).catch(() => ({ default: Missing }))
);

export const HomeTutorials: React.FC<{ onSeeAll: () => void }> = ({ onSeeAll }) => {
  const root = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  // The cards are fetched and drawn only once the section is really in view: 120px of it, not its top edge.
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '0px 0px -120px 0px' });
    seen.observe(root.current!);
    return () => seen.disconnect();
  }, []);
  return (
    <section ref={root} className="home-tutorials" aria-labelledby="home-tutorials">
      <h2 id="home-tutorials" className="title-hand sec-title mb-5">
        Tutorials
      </h2>
      {/* The cards' own height is kept for them (measured; words move beside the picture at 1240px), so the page does not jump. */}
      <div className="min-h-[1980px] min-[1240px]:min-h-[1690px] has-[.home-cards-missing]:min-h-0">
        {near && (
          <Suspense>
            <HelpCards ids={HOME_IDS} />
          </Suspense>
        )}
      </div>
      <button type="button" className="btn" onClick={onSeeAll}>
        See all tutorials
      </button>
    </section>
  );
};
