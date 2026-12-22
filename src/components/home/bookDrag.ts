/** Dragging a book from the shelf onto a folder: its group on the shelf, or its name in the sidebar. */

import type React from 'react';

const BOOK = 'application/x-marginalia-book';

export const startBookDrag = (e: React.DragEvent, id: string) => {
  e.dataTransfer.setData(BOOK, id);
  e.dataTransfer.effectAllowed = 'move';
};

/** Props for a place a book can be dropped. It carries `data-drop` while a book is over it. */
export const bookDrop = (onDrop: (id: string) => void) => {
  const over = (e: React.DragEvent, on: boolean) => e.currentTarget.toggleAttribute('data-drop', on);
  return {
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(BOOK)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      over(e, true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) over(e, false);
    },
    onDrop: (e: React.DragEvent) => {
      const id = e.dataTransfer.getData(BOOK);
      over(e, false);
      if (!id) return;
      e.preventDefault();
      onDrop(id);
    }
  };
};
