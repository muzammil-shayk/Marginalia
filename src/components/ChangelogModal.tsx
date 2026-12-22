/**
 * What's New: shown on the first launch after an update, and again from Settings.
 */

import React, { useEffect, useState } from 'react';
import { ChevronDown, X } from './icons';
import {
  CHANGELOG_RELEASES,
  getLatestRelease,
  type ChangelogCategory,
  type ReleaseNote
} from '../data/changelog';
import { Dialog } from './ui/Dialog';

interface ChangelogModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialVersion?: string;
}

const CATEGORY_LABELS: Record<ChangelogCategory, string> = {
  feature: 'Feature',
  improvement: 'Improvement',
  fix: 'Fix'
};

export const ChangelogModal: React.FC<ChangelogModalProps> = ({
  isOpen,
  onClose,
  initialVersion
}) => {
  const [selectedVersion, setSelectedVersion] = useState<string>(() => {
    return initialVersion || getLatestRelease().version;
  });

  useEffect(() => {
    if (isOpen) {
      if (initialVersion) {
        setSelectedVersion(initialVersion.replace(/^v/, ''));
      } else {
        setSelectedVersion(getLatestRelease().version);
      }
    }
  }, [isOpen, initialVersion]);

  if (!isOpen) return null;

  const activeRelease: ReleaseNote =
    CHANGELOG_RELEASES.find((r) => r.version === selectedVersion) || getLatestRelease();

  return (
    <Dialog
      title="What's New in Marginalia"
      onClose={onClose}
      className="wide sheet"
      header={
        <div className="sheet-head">
          <div>
            <p className="set-note tabular-nums">
              What&apos;s New · v{activeRelease.version} · {activeRelease.date}
            </p>
            <h2 className="title-hand text-[32px] [overflow-wrap:anywhere]">{activeRelease.title}</h2>
            {CHANGELOG_RELEASES.length > 1 && (
              <span className="pick mt-2">
                <select aria-label="Release" value={activeRelease.version} onChange={(e) => setSelectedVersion(e.target.value)}>
                  {CHANGELOG_RELEASES.map((rel) => (
                    <option key={rel.version} value={rel.version}>
                      v{rel.version}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </span>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="icon-btn">
            <X />
          </button>
        </div>
      }
    >
      {/* Focusable, so the notes scroll from the keyboard. */}
      <div className="sheet-body" tabIndex={0} role="region" aria-label="Release notes">
        <p className="text-[var(--text-2)]">{activeRelease.summary}</p>
        <ul className="mt-3">
          {activeRelease.highlights.map((item, idx) => (
            <li key={idx} className="py-3 border-t border-[var(--line)]">
              <h3 className="font-semibold">
                {item.title}
                <span className="ml-2 font-normal text-[12.5px] text-[var(--muted)]">{CATEGORY_LABELS[item.category] ?? CATEGORY_LABELS.feature}</span>
              </h3>
              <p className="text-[var(--text-2)]">{item.description}</p>
            </li>
          ))}
        </ul>
      </div>
      <div className="sheet-foot">
        <span className="set-note">
          Press <kbd className="font-sans font-semibold">Esc</kbd> to close
        </span>
        <button type="button" data-autofocus onClick={onClose} className="btn primary">
          Continue to Marginalia
        </button>
      </div>
    </Dialog>
  );
};
