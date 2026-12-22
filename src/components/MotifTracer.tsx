/**
 * Cross-text motif tracing: follow an image or idea (the moon, the beloved's lane, wine) across
 * every document in My Collections, or the ones picked. A motif is a name and the words that
 * stand for it; saved motifs live in the settings. Each passage found opens its document at that
 * place with the motif's words painted (`ReaderJump`). The trace exports as Markdown for an essay.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Trash2, X } from './icons';
import type { Motif, ReaderJump, UserSettings } from '../types';
import { listStoredDocuments, traceMotif, type MotifTraceResponse, type StoredDocumentMeta } from '../utils/documentStorage';
import { cleanTerms, traceMarkdown } from '../utils/motifTrace';
import { downloadTextFile } from '../utils/exportAnnotations';
import { Dialog } from './ui/Dialog';
import { plural } from '../utils/plural';
import { fileStem } from './marksArchiveFormat';

/** "moon, crescent; tide" → terms. Commas (also the Arabic comma), semicolons or new lines separate them. */
const splitTerms = (s: string) => cleanTerms(s.split(/[,;،\n]+/));

/** The snippet with each traced word picked out. */
function Marked({ text, terms }: { text: string; terms: string[] }) {
  const parts = useMemo(() => {
    const words = terms.map((t) => t.toLowerCase());
    const out: { s: string; on: boolean }[] = [];
    const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'giu');
    for (const piece of text.split(re)) if (piece) out.push({ s: piece, on: words.includes(piece.toLowerCase()) });
    return out;
  }, [text, terms]);
  return (
    <>
      {parts.map((p, i) =>
        p.on ? (
          <mark key={i} className="bg-violet-500/20 dark:bg-violet-400/30 text-inherit rounded-sm px-0.5">
            {p.s}
          </mark>
        ) : (
          <React.Fragment key={i}>{p.s}</React.Fragment>
        )
      )}
    </>
  );
}

export const MotifTracer: React.FC<{
  open: boolean;
  onClose: () => void;
  settings: UserSettings;
  onUpdateSettings: (update: (prev: UserSettings) => UserSettings) => void;
  onOpen: (meta: StoredDocumentMeta, jump: ReaderJump) => void;
}> = ({ open, onClose, settings, onUpdateSettings, onOpen }) => {
  const [name, setName] = useState('');
  const [termText, setTermText] = useState('');
  const [docs, setDocs] = useState<StoredDocumentMeta[]>([]);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [result, setResult] = useState<MotifTraceResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const motifs = settings.motifs ?? [];

  useEffect(() => {
    if (!open) return;
    void listStoredDocuments().then(setDocs);
  }, [open]);

  const terms = splitTerms(termText);
  const label = name.trim() || terms.join(', ');

  const run = async (t = terms) => {
    if (!t.length) return;
    setBusy(true);
    setError(null);
    const r = await traceMotif(t, picked ? [...picked] : undefined);
    setBusy(false);
    if ('error' in r) {
      setResult(null);
      setError(r.error);
    } else setResult(r);
  };

  const save = () => {
    if (!terms.length) return;
    const motif: Motif = { id: `mo-${Date.now().toString(36)}`, name: label, terms };
    onUpdateSettings((prev) => {
      const list = prev.motifs ?? [];
      const same = list.find((m) => m.name.toLowerCase() === motif.name.toLowerCase());
      return { ...prev, motifs: same ? list.map((m) => (m === same ? { ...same, terms } : m)) : [...list, motif] };
    });
  };

  const pickMotif = (m: Motif) => {
    setName(m.name);
    setTermText(m.terms.join(', '));
    void run(m.terms);
  };

  const byId = new Map(docs.map((d) => [d.id, d]));
  if (!open) return null;

  return (
    <Dialog
      title="Trace a motif"
      titleId="motif-title"
      onClose={onClose}
      className="wide"
      header={
        <div className="flex items-start gap-3">
          <h2 id="motif-title" className="title-hand flex-1">
            Trace a motif
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="icon-btn">
            <X />
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="set-note">Follow an image or idea through a poet’s whole collection. Give it the words that carry it; plurals are found too.</p>

            {motifs.length > 0 && (
              <div className="flex flex-wrap gap-1.5" aria-label="Saved motifs">
                {motifs.map((m) => (
                  <span key={m.id} className="inline-flex items-center rounded-lg border border-[var(--line-strong)] max-w-full">
                    <button type="button" onClick={() => pickMotif(m)} className="pl-2.5 pr-1 py-1 cursor-pointer truncate" title={m.terms.join(', ')}>
                      {m.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings((prev) => ({ ...prev, motifs: (prev.motifs ?? []).filter((x) => x.id !== m.id) }))}
                      aria-label={`Forget the motif ${m.name}`}
                      className="icon-btn small"
                    >
                      <Trash2 />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <form
              className="grid sm:grid-cols-[10rem_1fr_auto] gap-2 items-end"
              onSubmit={(e) => {
                e.preventDefault();
                void run();
              }}
            >
              <label className="set-note">
                Motif
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="The moon" className="field mt-1" />
              </label>
              <label className="set-note">
                Words that carry it
                <input
                  value={termText}
                  onChange={(e) => setTermText(e.target.value)}
                  placeholder="moon, crescent, lunar"
                  className="field mt-1"
                  data-autofocus
                />
              </label>
              <div className="flex gap-1.5">
                <button type="submit" disabled={!terms.length || busy} className="btn primary">
                  Trace
                </button>
                <button
                  type="button"
                  onClick={save}
                  disabled={!terms.length}
                  title="Keep this motif to trace again"
                  className="btn"
                >
                  Save
                </button>
              </div>
            </form>

            <details className="text-[12.5px]">
              <summary className="cursor-pointer text-[var(--muted)]">
                {picked ? `In ${plural(picked.size, 'chosen document')}` : 'In every document in My Collections'}
              </summary>
              <div className="mt-2 flex items-center gap-3 text-[12px]">
                <button type="button" className="btn small" onClick={() => setPicked(null)}>All</button>
                <button type="button" className="btn small" onClick={() => setPicked(new Set())}>None</button>
              </div>
              <ul className="mt-1.5 max-h-40 overflow-y-auto grid sm:grid-cols-2 gap-x-4 gap-y-1">
                {docs.map((d) => (
                  <li key={d.id}>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!picked || picked.has(d.id)}
                        onChange={(e) => {
                          const next = new Set(picked ?? docs.map((x) => x.id));
                          if (e.target.checked) next.add(d.id);
                          else next.delete(d.id);
                          setPicked(next.size === docs.length ? null : next);
                        }}
                        className="accent-[var(--color-accent)]"
                      />
                      <span className="truncate">{d.title}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </details>

            <div aria-live="polite" className="min-h-6">
              {busy && (
                <p className="flex items-center gap-2 text-[12.5px] text-[var(--muted)]">
                  <Loader2 className="w-4 h-4 animate-spin" /> Reading your collections…
                </p>
              )}
              {error && <p className="text-[var(--danger)]">{error}</p>}
              {result && !busy && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px]">
                      {result.total === 0
                        ? 'Not found in any document.'
                        : `${plural(result.total, 'passage')} in ${plural(result.results.length, 'document')}${result.truncated ? ' (the first 300 per document)' : ''}.`}
                    </p>
                    {result.total > 0 && (
                      <button
                        type="button"
                        onClick={() => downloadTextFile(traceMarkdown(label, terms, result.results), `${fileStem(label)} motif trace.md`, 'text/markdown')}
                        className="btn small"
                      >
                        <Download /> Save .md
                      </button>
                    )}
                  </div>
                  <div className="max-h-[50vh] overflow-y-auto space-y-4 pr-1">
                    {result.results.map((r) => (
                      <section key={r.id}>
                        <h3 className="title-hand text-[21px] leading-tight [overflow-wrap:anywhere]">
                          {r.title} <span className="font-sans text-[12px] text-[var(--muted)]">· {plural(r.hits.length, 'passage')}</span>
                        </h3>
                        <ul className="mt-1 space-y-1">
                          {r.hits.map((h, i) => (
                            <li key={i}>
                              <button
                                type="button"
                                disabled={!byId.has(r.id)}
                                onClick={() => {
                                  const meta = byId.get(r.id);
                                  if (!meta) return;
                                  onClose();
                                  onOpen(meta, { paragraphIndex: h.paragraphIndex, terms, label });
                                }}
                                className="list-row !items-start !gap-3"
                              >
                                <span className="shrink-0 w-14 text-[12px] text-[var(--muted)]">
                                  {r.location === 'page' ? `p. ${h.paragraphIndex + 1}` : `¶ ${h.paragraphIndex + 1}`}
                                </span>
                                <span className="flex-1 min-w-0 [overflow-wrap:anywhere]">
                                  <Marked text={h.snippet} terms={[h.match]} />
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                </div>
              )}
            </div>
      </div>
    </Dialog>
  );
};
