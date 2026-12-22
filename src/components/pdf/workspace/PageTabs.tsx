/** The PDF pages' paper tabs (`ui/PaperTabs`): on each page in the scrolling and grid views, down both edges of the book. */

import React, { useLayoutEffect, useMemo, useState } from 'react';
import type { Annotation } from '../annotationModel';
import { annotationBounds } from '../annotationModel';
import { BookEdges, PaperTabs } from '../../ui/PaperTabs';
import { lineTabs, tabMarks, themeTabs, type TabLook } from '../../../utils/paperTabs';

interface TabsShared {
  annotations: Annotation[];
  look: TabLook;
  lit: string | null;
  onOpen: (mark: Annotation) => void;
}

const placeOf = (a: Annotation) => ({ page: a.page, y: annotationBounds(a)?.y ?? 0 });

/** `view`: one page (tabs level with their lines), a page of a pair, or a small page of a grid (one per theme). */
export const PageTabs: React.FC<TabsShared & { page: number; H: number; view: 'page' | 'pair' | 'grid' }> = ({ annotations, page, H, view, ...rest }) => {
  const tabs = useMemo(() => {
    const marks = tabMarks(annotations);
    return view === 'grid' ? themeTabs(marks) : lineTabs(marks, (a) => placeOf(a).y * H - 2, H, view === 'page' ? 18 : 16);
  }, [annotations, H, view]);
  const [h, out] = { page: [18, 24], pair: [16, 20], grid: [13, 13] }[view];
  return <PaperTabs tabs={tabs} H={H} h={h} out={out} side={view === 'pair' && page % 2 === 1 ? 'l' : 'r'} label={`Tabs on page ${page}`} {...rest} />;
};

/** The open book's tabs (`BookEdges`), kept to the pages' own boxes. */
export const BookTabs: React.FC<TabsShared & { first: number; pageCount: number; bookRef: React.RefObject<HTMLElement | null>; scale: number }> = ({
  annotations,
  first,
  pageCount,
  bookRef,
  scale,
  ...rest
}) => {
  const [boxes, setBoxes] = useState<{ top: number; height: number }[]>([]);
  useLayoutEffect(() => {
    const pages = [first, first + 1].map((n) => bookRef.current?.querySelector<HTMLElement>(`[data-page-number="${n}"]`)).filter((el) => el != null);
    const measure = () => setBoxes(pages.map((el) => ({ top: el.offsetTop, height: el.offsetHeight })));
    measure();
    const observer = new ResizeObserver(measure);
    pages.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [bookRef, first, pageCount, scale]);
  const marks = useMemo(() => tabMarks(annotations), [annotations]);
  return <BookEdges marks={marks} at={placeOf} first={first} boxes={boxes} {...rest} />;
};
