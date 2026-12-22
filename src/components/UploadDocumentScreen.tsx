import React, { useState, useRef, useEffect } from 'react';
import { BookOpen, Loader2, AlertCircle } from './icons';
import { Screen, TransitionType } from '../types';
import type { LibraryDocument } from '../App';
import { filesFromDrop, pickDocumentAndSiblings } from '../utils/fileDrop';
import { isAnnotatableFormat } from '../utils/annotatableFormats';
import { storeUploadedDocument, storePastedDocument, storeHtmlDocument, openClassPack, type OpenedClassPack } from '../utils/documentStorage';
import { ErrorDialog } from './ErrorDialog';
import { plural } from '../utils/plural';

/** The paste box, kept while the app runs: opening the chosen file leaves this screen. */
let draft = { text: '', name: '', html: null as string | null };

interface UploadDocumentScreenProps {
  onNavigate: (screen: Screen, transition?: TransitionType) => void;
  isDark?: boolean;
  onSelectDocumentForAnalysis?: (title: string, text: string, format?: string, docId?: string) => void;
  /** Reopens a library document, re-fetching its text from the local store when needed. */
  onOpenLibraryDocument?: (doc: LibraryDocument) => void;
  uploadedLibrary?: LibraryDocument[];
  /** Signals that something new was written to disk, so the library panel can refresh. */
  onDocumentStored?: () => void;
  onOpenLibrary?: () => void;
  /** A teacher's class pack was opened as a new document. */
  onClassPackOpened?: (opened: OpenedClassPack) => void;
}

export const UploadDocumentScreen: React.FC<UploadDocumentScreenProps> = ({
  onNavigate,
  onSelectDocumentForAnalysis,
  onOpenLibraryDocument,
  uploadedLibrary = [],
  onDocumentStored,
  onOpenLibrary,
  onClassPackOpened
}) => {
  const packInputRef = useRef<HTMLInputElement>(null);
  const [packBusy, setPackBusy] = useState(false);
  const [packNote, setPackNote] = useState<string | null>(null);
  const openPack = async (file: File) => {
    setPackBusy(true);
    const opened = await openClassPack(await file.text());
    setPackBusy(false);
    if ('error' in opened) return setParseError(opened.error);
    setPackNote(
      `Opened “${opened.meta.title}” with ${opened.marks} of ${opened.teacher}’s marks.${opened.message ? ` ${opened.teacher} says: “${opened.message}”` : ''}`
    );
    onClassPackOpened?.(opened);
  };
  const [pastedText, setPastedText] = useState(draft.text);
  /** The name a pasted excerpt is filed under; blank files it as "Custom Annotations". */
  const [pastedName, setPastedName] = useState(draft.name);
  /**
   * The clipboard's own HTML from the last paste, so bold, italic, underline and line breaks
   * survive. Dropped as soon as the text is edited by hand: it would no longer match.
   */
  const [pastedHtml, setPastedHtml] = useState(draft.html);
  useEffect(() => {
    draft = { text: pastedText, name: pastedName, html: pastedHtml };
  }, [pastedText, pastedName, pastedHtml]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parsedText, setParsedText] = useState<string | null>(null);
  const [parsedFormat, setParsedFormat] = useState<string | null>(null);
  const [parsedTitle, setParsedTitle] = useState<string | null>(null);
  /** HTML imports only: the self-contained page the server converts to a PDF. */
  const [printableHtml, setPrintableHtml] = useState<string | null>(null);
  const [inlinedAssets, setInlinedAssets] = useState(0);
  /** True for a scanned PDF: it opens and annotates, but has no text to select, search or analyse. */
  const [textLayerMissing, setTextLayerMissing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [storing, setStoring] = useState<'file' | 'paste' | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /**
   * Stores the document on this device, then opens it.
   *
   * Where it opens depends on whether the format has pages to mark up. PDFs — and HTML books,
   * which are paginated into a PDF during the import — go to the annotating workspace, where
   * the reader sees the real document and decides for themselves whether to spend an AI call.
   * DOCX, EPUB and TXT are kept as their original bytes, have no page geometry to draw on, and
   * so continue to the analysis screen, which is likewise inert until its button is pressed.
   *
   * Storing is required rather than best-effort here: the workspace renders the stored original
   * by id, so there is nothing to show if the write failed. The error is surfaced instead.
   */
  const handleStartAnalysis = async (from: 'file' | 'paste') => {
    const file = from === 'file' ? selectedFile : null;
    const finalTitle = file ? parsedTitle || file.name.replace(/\.[^/.]+$/, "") : pastedName.trim() || 'Custom Annotations';
    const finalText = (file ? parsedText : pastedText) || '';
    const finalFormat = (file && parsedFormat) || 'TXT';

    if (!finalText.trim()) {
      setParseError('Please upload a file or paste some text before continuing.');
      return;
    }

    setStoring(from);
    setParseError(null);
    try {
      let meta;
      if (finalFormat === 'HTML' && printableHtml && file) {
        meta = await storeHtmlDocument({
          title: finalTitle,
          text: finalText,
          html: printableHtml,
          filename: file.name
        });
      } else if (file) {
        meta = await storeUploadedDocument({
          file,
          title: finalTitle,
          text: finalText,
          format: finalFormat
        });
      } else {
        // Pasted custom text keeps its own line breaks and indentation, and the clipboard's
        // formatting when the text is exactly what was pasted.
        meta = await storePastedDocument({
          title: finalTitle,
          text: finalText,
          format: finalFormat,
          layout: 'verbatim',
          ...(pastedHtml ? { html: pastedHtml } : {})
        });
        draft = { text: '', name: '', html: null };
      }

      onDocumentStored?.();
      onSelectDocumentForAnalysis?.(finalTitle, finalText, finalFormat, meta.id);
      onNavigate(isAnnotatableFormat(finalFormat) ? 'workspace' : 'reader', 'push');
    } catch (err: unknown) {
      console.error('Could not store the document.', err);
      setParseError(
        (err instanceof Error && err.message) || 'The document could not be saved to this device. Check available disk space and try again.'
      );
    } finally {
      setStoring(null);
    }
  };

  /**
   * Parses one batch of files: the document itself, plus any assets that came alongside it.
   *
   * The batch matters for HTML. A book saved as a page keeps its images in a sibling folder,
   * and those files have to be embedded before the page is printed or the PDF comes out with
   * the cover missing — so the picker takes several files and a drop descends into folders.
   */
  const ingestFiles = async (files: File[]) => {
    const picked = pickDocumentAndSiblings(files);
    if (!picked) {
      setParseError('No readable document was found there. Drop a PDF, HTML, DOCX, EPUB or TXT file.');
      return;
    }

    setSelectedFile(picked.document);
    setPrintableHtml(null);
    setInlinedAssets(0);
    setTextLayerMissing(false);
    setParsedTitle(null);
    setIsParsing(true);
    setParseError(null);

    try {
      // Loaded on first use: the EPUB/DOCX/HTML readers stay out of the start-up bundle.
      const { parseFile } = await import('../utils/fileParser');
      const parsed = await parseFile(picked.document, picked.siblings);
      setParsedText(parsed.text);
      setParsedFormat(parsed.format);
      setParsedTitle(parsed.title);
      setPrintableHtml(parsed.printableHtml ?? null);
      setInlinedAssets(parsed.inlinedAssets ?? 0);
      setTextLayerMissing(Boolean(parsed.textLayerMissing));
    } catch (err: unknown) {
      console.error('File parsing error:', err);
      setParsedText(null);
      setParsedFormat(null);
      setParseError((err instanceof Error && err.message) || 'Failed to read file contents.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    await ingestFiles(files);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = await filesFromDrop(e.dataTransfer);
    if (files.length === 0) return;
    await ingestFiles(files);
  };

  /** A chosen file that was read: it and the pasted text then each have their own button. */
  const fileReady = Boolean(selectedFile) && parsedText !== null;
  const openButton = (from: 'file' | 'paste') => {
    const instead = from === 'paste' && fileReady;
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void handleStartAnalysis(from);
        }}
        disabled={isParsing || storing !== null || (from === 'file' ? !fileReady : !pastedText.trim())}
        className={`btn ${instead ? '' : 'primary'}`}
      >
        {storing === from ? <Loader2 className="animate-spin" /> : <BookOpen />}
        {storing === from
          ? from === 'file' && parsedFormat === 'HTML' ? 'Paginating Book…' : 'Saving Document…'
          : instead
            ? 'Open pasted text instead'
            : from === 'file' && isAnnotatableFormat(parsedFormat) ? 'Open & Annotate' : 'Open & Read'}
      </button>
    );
  };

  return (
    <main className="screen" tabIndex={-1}>
      <div className="add-doc">
        <header className="app-drag page-head">
          <div>
            <h1 className="title-hand">Add Document</h1>
            <p className="mt-1 text-[15px] text-[var(--text-2)]">Files open in the annotating workspace.</p>
          </div>
        </header>

        <div className="add-cols">
          <div className="min-w-0">
          {/* The whole area takes a click or a drop; the button inside is the keyboard's way in. */}
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            data-dragging={isDragging || undefined}
            className="drop-zone"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.pdf,.docx,.epub,.htm,.html,.xhtml,.css,image/*"
              multiple
              onChange={handleFileSelect}
              onClick={(e) => e.stopPropagation()}
              className="hidden"
            />
            <div>
              <p className="flex items-center justify-center gap-2 font-semibold text-[18px]">
                {isParsing && <Loader2 className="w-5 h-5 shrink-0 animate-spin" />}
                {isParsing ? 'Reading document…' : selectedFile ? selectedFile.name : 'Drop a file here'}
              </p>
              <p role="status" className="text-[var(--muted)]">
                {selectedFile && typeof parsedText === 'string'
                  ? textLayerMissing
                    ? 'No text layer — opens for reading and hand annotation'
                    : `${plural(parsedText.split(/\s+/).filter(Boolean).length, 'word')} extracted cleanly` +
                      (parsedFormat === 'HTML'
                        ? inlinedAssets > 0
                          ? ` • ${plural(inlinedAssets, 'image')} embedded`
                          : ' • no images found beside it'
                        : '')
                  : 'PDF, HTML, TXT, DOCX and EPUB — drop the whole folder for an HTML book'}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button type="button" className={`btn ${selectedFile ? '' : 'primary'}`}>
                {selectedFile ? 'Choose another' : 'Choose file'}
              </button>
              {selectedFile && openButton('file')}
            </div>
          </div>

          {/* A scanned PDF is not an error — it opens and annotates; it just has no words to read. */}
          {textLayerMissing && !parseError && (
            <p className="mt-3 flex items-start gap-2 text-[var(--text-2)]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                This PDF is made of page images, with no text layer. It will open in the viewer and every annotation tool works on it
                — but text selection and search need machine-readable words, so those stay unavailable until the file is run through
                OCR.
              </span>
            </p>
          )}

          {/* Every way this screen can fail — an unreadable file, a store that would not write, a
              submit with nothing chosen — says so in the same dialog rather than in a banner the
              reader may already have scrolled past. */}
          <ErrorDialog
            open={Boolean(parseError)}
            title="Could not add that document"
            message={parseError ?? ''}
            onClose={() => setParseError(null)}
          />

          <section aria-labelledby="paste-heading" className="set-section mt-6 !border-t-0 space-y-2.5">
            <h2 id="paste-heading" className="title-hand">
              Paste text
            </h2>
            <label htmlFor="paste-text" className="set-note block">
              Annotations for excerpts — paste text here
            </label>
            <input
              id="paste-name"
              type="text"
              maxLength={300}
              value={pastedName}
              onChange={(e) => setPastedName(e.target.value)}
              placeholder="Give your excerpt a title"
              aria-label="Name for the pasted text"
              className="field"
            />
            <textarea
              id="paste-text"
              rows={5}
              placeholder="Paste a poem, a passage or a page…"
              value={pastedText}
              onPaste={(e) => {
                const html = e.clipboardData.getData('text/html');
                const plain = e.clipboardData.getData('text/plain');
                // Only a paste into an empty box is the whole document; a paste into existing text
                // makes a mix the HTML no longer describes.
                const whole = !pastedText.trim() || e.currentTarget.value.length === e.currentTarget.selectionEnd - e.currentTarget.selectionStart;
                setPastedHtml(html && whole ? html : null);
                if (html && whole) {
                  e.preventDefault();
                  setPastedText(plain);
                  if (parseError) setParseError(null);
                }
              }}
              onChange={(e) => {
                setPastedText(e.target.value);
                setPastedHtml(null);
                if (parseError) setParseError(null);
              }}
              className="field font-serif !text-[15px] leading-relaxed"
            />
            {fileReady && pastedText.trim() && (
              <p role="status" className="set-note">
                The button at the top opens your file, not this text. What you pasted stays here.
              </p>
            )}
            {(!fileReady || pastedText.trim()) && <div>{openButton('paste')}</div>}
          </section>

          </div>

          <div className="add-side min-w-0">
          {/* Class packs: a teacher's document and marks, opened with no account or internet. */}
          <section aria-labelledby="class-pack-heading" className="set-section">
            <div className="set-row">
              <div>
                <h3 id="class-pack-heading">Open a class pack</h3>
                <small>
                  A teacher’s reading with their marks, from a USB stick or shared folder. It is added to My Collections; your own marks
                  go on top.
                </small>
                {packNote && (
                  <p role="status" className="mt-1 [overflow-wrap:anywhere]">
                    {packNote}
                  </p>
                )}
              </div>
              <input
                ref={packInputRef}
                type="file"
                accept=".marginalia-class,application/json"
                className="hidden"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void openPack(f);
                }}
              />
              <button type="button" onClick={() => packInputRef.current?.click()} disabled={packBusy} className="btn">
                {packBusy && <Loader2 className="animate-spin" />}
                Choose file…
              </button>
            </div>
          </section>

          <section id="recent-documents-section" aria-labelledby="recent-heading" className="set-section">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="recent-heading" className="title-hand text-[28px]">
                Recent
              </h2>
              {onOpenLibrary && (
                <button type="button" onClick={onOpenLibrary} className="btn plain small">
                  Open My Collections
                </button>
              )}
            </div>

            {uploadedLibrary.length > 0 ? (
              <ul>
                {uploadedLibrary.map((doc) => (
                  <li key={doc.id}>
                    {/* The handler fetches the text and navigates once it has it; navigating here too would race it. */}
                    <button type="button" aria-label={`Open ${doc.title}`} onClick={() => onOpenLibraryDocument?.(doc)} className="list-row @min-[820px]:flex-col @min-[820px]:items-stretch @min-[820px]:gap-0.5">
                      <span className="flex-1 min-w-0 truncate font-semibold @min-[820px]:flex-none">{doc.title}</span>
                      <span className="shrink-0 text-[12.5px] text-[var(--muted)] tabular-nums">
                        {plural(doc.wordCount, 'word')} • Added {doc.date}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[var(--muted)]">Nothing here yet. Add a file or paste text above.</p>
            )}
          </section>
          </div>
        </div>
      </div>
    </main>
  );
};
