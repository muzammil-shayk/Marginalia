/**
 * Settings: updates (desktop only), About and the legal documents.
 */

import React from 'react';
import { ChevronDown, AlertTriangle, ExternalLink } from '../icons';
import privacyText from '../../../PRIVACY.md?raw';
import termsText from '../../../TERMS.md?raw';
import { AppInfo, UpdateStatus } from '../../utils/documentStorage';
import type { DesktopBridge } from '../../utils/documentStorage';

export interface SettingsAboutProps {
  appInfo: AppInfo | null;
  autoUpdateEnabled: boolean;
  bridge: DesktopBridge | null;
  expandedLegalDoc: "privacy" | "terms" | null;
  handleCheckForUpdates: () => void;
  handleToggleAutoUpdate: () => void;
  onOpenChangelog: (() => void) | undefined;
  onShowTutorial: (() => void) | undefined;
  setExpandedLegalDoc: React.Dispatch<React.SetStateAction<"privacy" | "terms" | null>>;
  updateStatus: UpdateStatus;
}

export const SettingsAbout: React.FC<SettingsAboutProps> = ({ appInfo, autoUpdateEnabled, bridge, expandedLegalDoc, handleCheckForUpdates, handleToggleAutoUpdate, onOpenChangelog, onShowTutorial, setExpandedLegalDoc, updateStatus }) => (
  <>
    {/* UPDATES — checks a GitHub release feed and installs in place; the library and every
        setting live outside the app's install directory, so a new build never touches them. */}
    {bridge && (
      <section id="settings-updates-section" aria-labelledby="updates-heading" className="set-section">
        <h2 id="updates-heading" className="title-hand">
          Updates
        </h2>
        <div className="set-row">
          <div>
            <h3>Check for updates automatically</h3>
            <small>Downloads a new version in the background and installs it the next time you quit.</small>
          </div>
          <button type="button" role="switch" aria-checked={autoUpdateEnabled} aria-label="Check for updates automatically" onClick={handleToggleAutoUpdate} className="switch" />
        </div>
        <div className="set-row">
          <div role="status" className="[overflow-wrap:anywhere]">
            {updateStatus.state === 'checking' && <span className="text-[var(--muted)]">Checking for updates…</span>}
            {updateStatus.state === 'not-available' && <span className="text-[var(--muted)]">You&apos;re up to date.</span>}
            {updateStatus.state === 'available' && <span className="text-[var(--muted)]">Version {updateStatus.version} found — downloading…</span>}
            {updateStatus.state === 'downloading' && (
              <>
                <span className="text-[var(--muted)] block mb-1.5">Downloading update… {updateStatus.percent}%</span>
                <span className="meter">
                  <i style={{ width: `${updateStatus.percent}%` }} />
                </span>
              </>
            )}
            {updateStatus.state === 'downloaded' && <span>Version {updateStatus.version} is ready to install.</span>}
            {/* The reason, not just the fact: a manifest pointing at a missing file looked identical to being offline. */}
            {updateStatus.state === 'error' && (
              <span className="flex items-start gap-1.5 text-[var(--danger)]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="line-clamp-2">Update check failed{updateStatus.message ? `: ${updateStatus.message}` : '.'}</span>
              </span>
            )}
            {updateStatus.state === 'idle' && <span className="text-[var(--muted)]">{appInfo ? `Running version ${appInfo.version}.` : ''}</span>}
          </div>
          {updateStatus.state === 'downloaded' ? (
            <button type="button" onClick={() => void bridge.quitAndInstallUpdate()} className="btn primary">
              Restart &amp; Update
            </button>
          ) : (
            <button type="button" onClick={handleCheckForUpdates} disabled={updateStatus.state === 'checking' || updateStatus.state === 'downloading'} className="btn">
              Check Now
            </button>
          )}
        </div>
      </section>
    )}

    {/* ABOUT — version and platform, the desktop equivalent of a footer. */}
    <section id="settings-about-section" aria-labelledby="about-heading" className="set-section">
      <h2 id="about-heading" className="title-hand">
        About
      </h2>
      <div className="set-row">
        <div>
          Marginalia
          <small className="tabular-nums">
            {appInfo ? `Version ${appInfo.version} · ${appInfo.platform === 'darwin' ? 'macOS' : appInfo.platform === 'win32' ? 'Windows' : 'Linux'}` : '—'}
          </small>
        </div>
        {onOpenChangelog && (
          <button type="button" onClick={onOpenChangelog} className="btn">
            What&apos;s New
          </button>
        )}
      </div>
      {onShowTutorial && (
        <div className="set-row">
          <div>Picture tour</div>
          <button type="button" onClick={onShowTutorial} className="btn">
            Show tutorial
          </button>
        </div>
      )}
      <p className="set-note mt-2">
        For close readers,
        <br />
        Built with care by Shama Iqbal Hussain.
      </p>
    </section>

    {/* LEGAL — the Privacy Policy and Terms (which also cover the app's name) ship with the
        app itself, so they're readable without a network connection or a web browser. */}
    <section id="settings-legal-section" aria-labelledby="legal-heading" className="set-section">
      <h2 id="legal-heading" className="title-hand">
        Legal
      </h2>
      {(
        [
          { key: 'privacy' as const, label: 'Privacy Policy', text: privacyText },
          { key: 'terms' as const, label: 'Terms of Service', text: termsText }
        ]
      ).map(({ key, label, text }) => {
        const isOpen = expandedLegalDoc === key;
        return (
          <div key={key} className="border-b border-[var(--line)]">
            <button type="button" aria-expanded={isOpen} onClick={() => setExpandedLegalDoc(isOpen ? null : key)} className="list-row !border-0 justify-between !items-center font-semibold">
              <span>{label}</span>
              <ChevronDown className={`w-4 h-4 text-[var(--muted)] transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && (
              <div tabIndex={0} role="region" aria-label={label} className="max-h-72 overflow-y-auto px-2 pb-3 whitespace-pre-wrap text-[12.5px] leading-relaxed text-[var(--text-2)] select-text">
                {text}
              </div>
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3">
        <a href="/legal/LICENSE" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 underline underline-offset-4">
          MIT License <ExternalLink className="w-3.5 h-3.5" />
        </a>
        <a href="/legal/THIRD_PARTY_NOTICES.txt" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 underline underline-offset-4">
          Third-Party Notices <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
      <p className="set-note mt-3">
        "Marginalia" is the name of this app only — it is not affiliated with any other project or service that happens to share the name.
      </p>
    </section>
  </>
);
