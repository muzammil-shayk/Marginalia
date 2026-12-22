/**
 * "Send feedback": the sidebar item and the occasional prompt (from the 5th launch; "Not now"
 * brings it back 15 launches on, "Don't ask again" ends it; kept in the main-process config.json).
 * Both open a small dialog: a link to the feedback form (FEEDBACK_URL, a Google Form, opened in
 * the reader's own browser) and the email address as selectable text. Marginalia sends nothing
 * itself.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, X } from './icons';
import { answerFeedbackPrompt, desktopBridge, getFeedbackDue } from '../utils/documentStorage';
import { FEEDBACK_EMAIL, feedbackFormUrl, feedbackMailto } from '../utils/feedback';
import { CURRENT_APP_VERSION } from '../data/changelog';
import { Dialog } from './ui/Dialog';

const OPEN_EVENT = 'marginalia:open-feedback';

/** Opens the Send feedback dialog (from the sidebar, the drawer or the prompt). */
export function openFeedback(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** The dialog, mounted once in App; opened by `openFeedback()`. */
export const FeedbackDialog: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const show = () => {
      setCopied(false);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);
  const close = () => setOpen(false);
  if (!open) return null;
  const form = feedbackFormUrl();
  return (
    <Dialog
      title="Send feedback"
      titleId="feedback-dialog-title"
      onClose={close}
      header={
        <div className="flex items-start gap-3">
          <h2 id="feedback-dialog-title" className="title-hand flex-1">
            Send feedback
          </h2>
          <button type="button" onClick={close} aria-label="Close" className="icon-btn">
            <X />
          </button>
        </div>
      }
    >
      <p>What helps, what gets in the way, what you would like next: a line or two shapes the next version.</p>

      {form && (
        <div className="mt-4 space-y-2">
          <button
            type="button"
            data-autofocus
            onClick={() => {
              // The shell opens https links in the reader's own browser (main.cjs).
              window.open(form, '_blank', 'noopener');
              void answerFeedbackPrompt('sent');
              close();
            }}
            className="btn primary w-full"
          >
            Open the feedback form
            <ExternalLink />
          </button>
          <p className="set-note">
            The form is hosted by Google (Google Forms) and opens in your browser. What you write there goes to Google and to the
            Marginalia team. Marginalia itself sends nothing.
          </p>
        </div>
      )}

      <div className={`mt-4 space-y-2 ${form ? 'pt-4 border-t border-[var(--line)]' : ''}`}>
        <p className="set-note">{form ? 'Or write to us:' : 'Write to us:'}</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="select-all font-mono text-[13px] px-2 py-1 rounded-md border border-[var(--line)] [overflow-wrap:anywhere]">{FEEDBACK_EMAIL}</span>
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard?.writeText(FEEDBACK_EMAIL).then(
                () => setCopied(true),
                () => setCopied(false)
              )
            }
            className="btn"
            aria-label="Copy the email address"
          >
            {copied ? <Check /> : <Copy />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            data-autofocus={form ? undefined : true}
            onClick={() => {
              void sendFeedback();
              close();
            }}
            className="btn"
          >
            Write an email
          </button>
        </div>
        {copied && (
          <span role="status" className="sr-only">
            Email address copied
          </span>
        )}
      </div>
    </Dialog>
  );
};

/** Opens the feedback email and records that it was sent, so the prompt stops. */
export async function sendFeedback(): Promise<void> {
  let platform: string | undefined;
  try {
    platform = (await desktopBridge()?.getAppInfo())?.platform;
  } catch {
    /* the email simply says less */
  }
  // The shell's window-open handler hands this one address, and no other mailto:, to the mail app (main.cjs).
  window.open(feedbackMailto({ version: CURRENT_APP_VERSION, platform }), '_blank', 'noopener');
  void answerFeedbackPrompt('sent');
}

/**
 * The prompt: a small card at the bottom corner, never over a reading screen's first seconds
 * (shown 20 s after launch) and never while another dialog is open.
 */
export const FeedbackPrompt: React.FC<{ blocked: boolean }> = ({ blocked }) => {
  const [due, setDue] = useState(false);
  const [ready, setReady] = useState(false);
  const firstRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let live = true;
    void getFeedbackDue().then((d) => live && setDue(d));
    const t = window.setTimeout(() => live && setReady(true), 20_000);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, []);
  const open = due && ready && !blocked;
  useEffect(() => {
    if (open) firstRef.current?.focus({ preventScroll: true });
  }, [open]);
  if (!open) return null;

  const answer = (a: 'later' | 'never') => {
    setDue(false);
    void answerFeedbackPrompt(a);
  };
  return (
    <div
      role="dialog"
      aria-labelledby="feedback-prompt-title"
      className="fixed z-[55] bottom-4 right-4 max-md:bottom-[calc(5rem+env(safe-area-inset-bottom))] w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 text-[13.5px] leading-normal text-[var(--text)] shadow-[var(--shadow-pop)] motion-safe:animate-[panel-in_220ms_var(--ease-out)]"
      onKeyDown={(e) => {
        if (e.key === 'Escape') answer('later');
      }}
    >
      <div className="flex items-start gap-2">
        <h2 id="feedback-prompt-title" className="title-hand flex-1 text-[24px]">
          How is Marginalia working for you?
        </h2>
        <button type="button" onClick={() => answer('later')} aria-label="Not now" className="icon-btn small">
          <X />
        </button>
      </div>
      <p className="mt-1 text-[var(--muted)]">A line or two about what helps and what gets in the way shapes the next version.</p>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={() => answer('never')} className="btn plain small mr-auto text-[var(--muted)]">
          Don’t ask again
        </button>
        <button type="button" onClick={() => answer('later')} className="btn small">
          Not now
        </button>
        <button
          ref={firstRef}
          type="button"
          onClick={() => {
            setDue(false);
            // Answered: the prompt does not come back, whatever is then sent from the dialog.
            void answerFeedbackPrompt('sent');
            openFeedback();
          }}
          className="btn primary small"
        >
          Send feedback
        </button>
      </div>
    </div>
  );
};
