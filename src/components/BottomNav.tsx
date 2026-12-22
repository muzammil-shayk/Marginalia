import React, { useState } from 'react';
import { NAV, isCurrent, type NavItem } from './navItems';
import { Screen, TransitionType } from '../types';
import { motion, useScroll, useMotionValueEvent } from 'motion/react';

interface BottomNavProps {
  currentScreen: Screen;
  onNavigate: (screen: Screen, transition?: TransitionType) => void;
  isDark?: boolean;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentScreen,
  onNavigate,
  isDark = false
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
      className={`fixed bottom-0 z-30 w-full max-w-full overflow-hidden border-t px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] transition-colors md:hidden ${
        isDark 
          ? 'bg-night/95 border-white/5 text-stone-300 backdrop-blur-md' 
          : 'bg-paper/95 border-black/6 text-stone-700 backdrop-blur-md'
      }`}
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
              className={`flex items-center justify-center p-2.5 rounded-full cursor-pointer active:scale-95 transition-[color,background-color,transform] duration-150 ease-out ${
                current ? 'bg-nav-active text-nav-active-fg' : 'text-muted hover:text-nav-active-fg hover:bg-nav-hover'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
            </button>
          );
        })}
      </div>
    </motion.nav>
  );
};
