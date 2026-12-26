import React, { useEffect, useId, useState } from 'react';
import mermaid from 'mermaid';

function normalizeMermaidForRender(raw) {
  let s = String(raw || '')
    .replace(/```mermaid\s*/gi, '')
    .replace(/```/g, '')
    .replace(/[⟶→➜⇒]/g, '-->')
    .replace(/<br\s*\/?>/gi, ' - ')
    .replace(/•/g, '-')
    .trim();

  // Auto-quote unquoted node labels like A[Some (text)] -> A["Some (text)"]
  s = s.replace(/([A-Za-z0-9_]+)\[([^\]"]+)\]/g, (_, id, label) => {
    const clean = label.replace(/"/g, "'").trim();
    return `${id}["${clean}"]`;
  });

  return s;
}

export default function MermaidDiagram({ title, code }) {
  const uid = useId().replace(/:/g, '_');
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const cleanCode = normalizeMermaidForRender(code);
    if (!cleanCode) {
      setFailed(true);
      return;
    }

    const isDark = document.documentElement.classList.contains('dark');
    mermaid.initialize({
      startOnLoad: false,
      theme: isDark ? 'dark' : 'neutral',
      securityLevel: 'strict',
      fontFamily: 'Inter, sans-serif',
      flowchart: { curve: 'basis', padding: 16 },
    });

    mermaid
      .render(`mmd_${uid}_${Date.now()}`, cleanCode)
      .then(({ svg: rendered }) => {
        if (active) {
          setSvg(rendered);
          setFailed(false);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [code, uid]);

  if (!code) return null;

  return (
    <div className="my-4 rounded-md border overflow-hidden" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-page)' }}>
      {title && (
        <div className="px-4 py-2 border-b text-xs font-medium" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
          {title}
        </div>
      )}
      {failed ? (
        <pre className="p-4 text-xs font-mono-num overflow-x-auto whitespace-pre-wrap" style={{ color: 'var(--text-secondary)' }}>
          {code}
        </pre>
      ) : (
        <div
          className="p-4 overflow-x-auto flex justify-center [&>svg]:max-w-full [&>svg]:h-auto"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
    </div>
  );
}
