import React from 'react';
import { GuideSection } from './GuideSection';

/** Help: how each feature works, from real screenshots. The first-launch tour links here. */
export const HelpScreen: React.FC<{ isDark: boolean }> = ({ isDark }) => (
  <main className="screen" tabIndex={-1}>
    <header className="app-drag page-head">
      <h1 className="title-hand">Help</h1>
    </header>
    <GuideSection isDark={isDark} />
  </main>
);
