/**
 * The PDF workspace's Export: the annotated PDF first, then the marks archive.
 */

import React from 'react';
import { Loader2 } from '../../icons';
import { ArchivePanel, type ArchiveRow } from '../../MarksArchive';
import { BarPanel } from '../../ReadingBar';

export const ExportMenu: React.FC<{ onExport: () => void; isExporting: boolean; rows: ArchiveRow[] }> = ({ onExport, isExporting, rows }) => (
  <BarPanel
    label="Export"
    tip="Export the annotated PDF, your marks or a commonplace book"
    panelLabel="Export options"
    width={400}
    className="btn"
    button={
      <>
        {isExporting && <Loader2 aria-hidden className="motion-safe:animate-spin" />}
        Export
      </>
    }
  >
    {(close) => (
      <>
        <div className="px-3 py-2.5 flex items-center justify-between gap-3 border-b border-[var(--line)]">
          <div className="min-w-0">
            <div className="font-semibold text-[13.5px]">Annotated PDF</div>
            <div className="text-[12.5px] text-muted leading-snug">Your marks embedded as real PDF annotations.</div>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={() => {
              onExport();
              close();
            }}
            className="btn primary small"
          >
            Save PDF
          </button>
        </div>
        <ArchivePanel rows={rows} compact onAction={close} />
      </>
    )}
  </BarPanel>
);
