import React, { useMemo, useState } from 'react';
import { X, Download, Search, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import { api } from '../lib/api';

export default function DocumentPreviewModal({ doc, onClose }) {
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState(100);
  const [pageIdx, setPageIdx] = useState(0);

  const sections = useMemo(() => {
    const raw = doc?.text_content || '';
    if (!raw) return [];
    const parts = raw.split(/(\[(?:Page|Slide) \d+\])/g).filter(Boolean);
    const grouped = [];
    for (let i = 0; i < parts.length; i++) {
      if (/^\[(?:Page|Slide) \d+\]$/.test(parts[i])) {
        grouped.push({ label: parts[i].slice(1, -1), text: (parts[i + 1] || '').trim() });
        i++;
      } else if (parts[i].trim()) {
        grouped.push({ label: `Section ${grouped.length + 1}`, text: parts[i].trim() });
      }
    }
    return grouped.length ? grouped : [{ label: 'Document Text', text: raw }];
  }, [doc?.text_content]);

  const filtered = useMemo(() => {
    if (!query.trim()) return sections;
    const q = query.toLowerCase();
    return sections.filter((s) => s.text.toLowerCase().includes(q) || s.label.toLowerCase().includes(q));
  }, [sections, query]);

  const isPdfOriginal = doc.hasOriginalFile && doc.file_type === 'pdf';
  const isImageOriginal = doc.hasOriginalFile && ['png', 'jpg', 'jpeg', 'webp'].includes(doc.file_type);
  const fileUrl = api.getDocumentFileUrl(doc.id, false);
  const downloadUrl = api.getDocumentFileUrl(doc.id, true);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
      <div
        className="w-full max-w-5xl h-[88vh] rounded-lg border flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-text)' }} />
            <span className="font-medium text-sm truncate">{doc.filename}</span>
            <span className="text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
              ({doc.page_count || sections.length} {doc.file_type === 'pptx' ? 'slides' : 'pages'})
            </span>
          </div>

          <div className="flex items-center gap-2">
            {!isPdfOriginal && (
              <>
                <div className="relative w-44 hidden sm:block">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPageIdx(0);
                    }}
                    placeholder="Search text..."
                    className="w-full pl-8 pr-2 py-1 rounded border text-xs bg-transparent"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                </div>
                <button
                  onClick={() => setZoom((z) => Math.max(70, z - 15))}
                  className="p-1.5 rounded border cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                  title="Zoom out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono-num w-10 text-center">{zoom}%</span>
                <button
                  onClick={() => setZoom((z) => Math.min(160, z + 15))}
                  className="p-1.5 rounded border cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                  title="Zoom in"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {doc.hasOriginalFile && (
              <a
                href={downloadUrl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border text-xs font-medium"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
              >
                <Download className="w-3.5 h-3.5" /> Download
              </a>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded border cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-hidden flex flex-col">
          {isPdfOriginal ? (
            <iframe title={doc.filename} src={fileUrl} className="w-full h-full border-0 bg-white" />
          ) : isImageOriginal ? (
            <div className="flex-1 overflow-auto flex items-center justify-center p-6" style={{ backgroundColor: 'var(--bg-page)' }}>
              <img
                src={fileUrl}
                alt={doc.filename}
                style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'center center' }}
                className="max-w-full rounded border transition-transform"
              />
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto p-6 space-y-6" style={{ backgroundColor: 'var(--bg-page)', fontSize: `${zoom}%` }}>
                {!doc.hasOriginalFile && doc.file_type !== 'txt' && (
                  <div className="px-3 py-2 rounded border text-xs" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                    Showing extracted {doc.file_type === 'pptx' ? 'slide' : 'page'} content for this document.
                  </div>
                )}

                {filtered.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    No matching text found.
                  </p>
                ) : (
                  filtered.map((sec, idx) => (
                    <div
                      key={idx}
                      id={`preview-sec-${idx}`}
                      className="p-5 rounded-md border"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="text-[11px] font-mono-num font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--accent-text)' }}>
                        {sec.label}
                      </div>
                      <p className="whitespace-pre-wrap text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                        {sec.text}
                      </p>
                    </div>
                  ))
                )}
              </div>

              {filtered.length > 1 && (
                <div className="px-4 py-2 border-t flex items-center justify-between text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
                  <button
                    onClick={() => {
                      const next = Math.max(0, pageIdx - 1);
                      setPageIdx(next);
                      document.getElementById(`preview-sec-${next}`)?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    disabled={pageIdx === 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border disabled:opacity-40 cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Prev
                  </button>
                  <span className="font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                    {filtered[pageIdx]?.label || `1 of ${filtered.length}`}
                  </span>
                  <button
                    onClick={() => {
                      const next = Math.min(filtered.length - 1, pageIdx + 1);
                      setPageIdx(next);
                      document.getElementById(`preview-sec-${next}`)?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    disabled={pageIdx >= filtered.length - 1}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border disabled:opacity-40 cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
