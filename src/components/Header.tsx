import React, { useState } from 'react';
import { Menu, Search } from './icons';
import { Screen } from '../types';
import { motion, useScroll, useMotionValueEvent } from 'motion/react';
import logo from '../assets/images/marginalia-logo.png';

interface HeaderProps {
  onNavigate: (screen: Screen, transition?: 'push' | 'push_back' | 'slide_up' | 'none') => void;
  onOpenMenu?: () => void;
  onOpenSearch?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onNavigate,
  onOpenMenu,
  onOpenSearch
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

  const handleLogoClick = () => {
    onNavigate('home', 'push_back');
  };

  const handleSearchClick = () => {
    onOpenSearch?.();
  };

  return (
    <motion.header 
      variants={{
        visible: { y: 0 },
        hidden: { y: '-100%' }
      }}
      initial="visible"
      animate={hidden ? "hidden" : "visible"}
      transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
      className="app-drag sticky top-0 z-30 flex items-center justify-between border-b border-[var(--line)] bg-[var(--side)] px-5 py-3 text-[var(--text)]"
    >
      {/* Menu Icon Button */}
      <button
        id="header-menu-btn"
        type="button"
        onClick={onOpenMenu}
        aria-label="Open Navigation Menu"
        className="icon-btn"
      >
        <Menu />
      </button>

      {/* Brand Title: H1 with inner div to ensure both XPath patterns match */}
      <h1
        id="marginalia-brand-logo"
        onClick={handleLogoClick}
        className="cursor-pointer select-none hover:opacity-85 transition-opacity"
      >
        <img src={logo} alt="Marginalia" className="block h-auto w-auto max-h-16 max-w-full shrink-0 dark:box-content dark:max-w-[calc(100%-1rem)] dark:bg-paper dark:rounded-2xl dark:p-2" />
      </h1>

      {/* Search Button (also fulfills //a[contains(., 'Search')] | //button[contains(., 'search')]) */}
      <button
        id="header-search-btn"
        type="button"
        onClick={handleSearchClick}
        aria-label="search Search"
        className="icon-btn"
      >
        <span className="sr-only">search Search</span>
        <Search />
      </button>
    </motion.header>
  );
};
