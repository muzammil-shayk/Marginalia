import React from 'react';

/** A theme's paper flag: its colour, and one of five cuts by its place in the list, so close colours differ. */
export const ThemeFlag: React.FC<{ color: string; /** Place among the themes, or 'term' for terminology. */ cut: number | 'term' }> = ({ color, cut }) => (
  <span aria-hidden="true" className="flag" data-cut={cut === 'term' ? cut : cut % 5} style={{ '--c': color } as React.CSSProperties} />
);
