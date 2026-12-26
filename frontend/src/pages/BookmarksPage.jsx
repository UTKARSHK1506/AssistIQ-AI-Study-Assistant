import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Trash2, ExternalLink } from 'lucide-react';
import { api } from '../lib/api';

export default function BookmarksPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api
      .getBookmarks()
      .then(setItems)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleDelete = async (id) => {
    await api.deleteBookmark(id);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <h1 className="font-serif-editorial text-3xl font-semibold tracking-tight">Bookmarked Concepts</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
          Important definitions and concepts saved from your document workspaces.
        </p>
      </div>

      {loading ? (
        <div className="h-32 rounded-lg border bg-[var(--bg-surface)] animate-pulse" style={{ borderColor: 'var(--border-subtle)' }} />
      ) : items.length === 0 ? (
        <div className="p-10 rounded-lg border text-center space-y-2" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <Bookmark className="w-8 h-8 mx-auto" style={{ color: 'var(--text-muted)' }} />
          <p className="text-sm font-medium">No bookmarks yet</p>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Open any document&apos;s Concepts tab and click the bookmark icon to save high-yield definitions here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((b) => (
            <div key={b.id} className="p-5 rounded-lg border flex flex-col justify-between gap-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold text-base">{b.title}</h2>
                  <button onClick={() => handleDelete(b.id)} className="p-1 cursor-pointer" style={{ color: 'var(--text-muted)' }} aria-label="Remove bookmark">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-sm mt-2 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {b.content}
                </p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t text-xs" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                <span>{b.source_ref || 'Saved concept'}</span>
                {b.document_id && (
                  <Link to={`/workspace/${b.document_id}`} className="inline-flex items-center gap-1 font-medium" style={{ color: 'var(--accent-text)' }}>
                    {b.document_name || 'Open document'} <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
