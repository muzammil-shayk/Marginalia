import React, { useState } from 'react';
import { NAV, isCurrent, type NavItem } from './navItems';
import { Screen, TransitionType } from '../types';
import { motion, useScroll, useMotionValueEvent } from 'motion/react';

interface BottomNavProps {
  currentScreen: Screen;
  onNavigate: (screen: Screen, transition?: TransitionType) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentScreen,
  onNavigate
}) => {
  const { scrollY } = useScroll();
  const [hidden, setHidden] = useState(false);

  useMotionValueEvent(scrollY, "change", (latest) => {
    const previous = scrollY.getPrevious() ?? 0;
    // Only hide after scrolling down past a threshold, show immediately on scroll up
    if (latest > previous && latest > 80) {
      setHidden(true);
    } else {
      setHidden(false);
    }
  });

  const tabs: NavItem[] = [NAV.home, NAV.tracker, NAV.upload, NAV.settings, NAV.help];

  return (
    <motion.nav
      variants={{
        visible: { y: 0 },
        hidden: { y: '100%' }
      }}
      initial="visible"
      animate={hidden ? "hidden" : "visible"}
      transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
      id="bottom-navigation-bar"
      className="bottom-nav md:hidden"
    >
      <div className="flex items-center justify-around max-w-sm mx-auto w-full">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const current = isCurrent(tab, currentScreen);
          return (
            <button
              key={tab.screen}
              type="button"
              aria-current={current ? 'page' : undefined}
              aria-label={tab.label}
              title={tab.label}
              onClick={() => currentScreen !== tab.screen && onNavigate(tab.screen, tab.transition)}
              className="bottom-item"
            >
              <Icon />
            </button>
          );
        })}
      </div>
    </motion.nav>
  );
};
