export function downloadFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportDocumentToMarkdown(doc) {
  const title = doc.filename || 'Study Document';
  const quick = doc.quickSummary;
  const lines = [
    `# ${title}`,
    '',
    `**Subject:** ${doc.subject || 'General'}  `,
    `**Created:** ${doc.created_at ? new Date(doc.created_at).toLocaleDateString() : 'N/A'}`,
    '',
    '## Quick Summary',
    quick?.overview || doc.summary || '_No summary available._',
    '',
  ];

  if (doc.topicExplanations?.length) {
    lines.push('## Detailed Topic Explanations');
    doc.topicExplanations.forEach((t, idx) => {
      lines.push(`### ${idx + 1}. ${t.title}${t.sourceRef ? ` (${t.sourceRef})` : ''}`);
      lines.push(t.explanation);
      if (t.howItWorks?.length) {
        lines.push('', '**How it works:**');
        t.howItWorks.forEach((s, si) => lines.push(`${si + 1}. ${s}`));
      }
      if (t.importantPoints?.length) {
        lines.push('', '**Important points:**');
        t.importantPoints.forEach((p) => lines.push(`- ${p}`));
      }
      if (t.example) {
        lines.push('', `> **Example:** ${t.example}`);
      }
      lines.push('');
    });
  }

  if (doc.keyConcepts?.length) {
    lines.push('## Key Concepts & Definitions');
    doc.keyConcepts.forEach((c) => {
      const ref = c.sourceRef ? ` (${c.sourceRef})` : '';
      lines.push(`- **${c.term}**${ref}: ${c.definition}`);
    });
    lines.push('');
  }

  if (doc.keyPoints?.length) {
    lines.push('## Key Takeaways');
    doc.keyPoints.forEach((p, idx) => {
      lines.push(`${idx + 1}. ${p}`);
    });
    lines.push('');
  }

  if (doc.notes?.length) {
    lines.push('## Personal Notes');
    doc.notes.forEach((n) => {
      if (n.content?.trim()) {
        lines.push(`### ${n.topic_title}`, n.content.trim(), '');
      }
    });
  } else if (doc.personalNotes?.trim()) {
    lines.push('## Personal Notes');
    lines.push(doc.personalNotes.trim());
    lines.push('');
  }

  if (doc.flashcards?.length) {
    lines.push('## Flashcards');
    doc.flashcards.forEach((f) => {
      lines.push(`- **${f.term}**: ${f.definition}`);
    });
    lines.push('');
  }

  const safeName = title.replace(/\.[^/.]+$/, '').replace(/[^a-z0-9_-]/gi, '_');
  downloadFile(`${safeName}_notes.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
}

export function exportDocumentToPrintPDF(doc) {
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    window.print();
    return;
  }

  const escapeHtml = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const conceptsHtml = (doc.keyConcepts || [])
    .map(
      (c) =>
        `<li><strong>${escapeHtml(c.term)}</strong>${c.sourceRef ? ` <em>(${escapeHtml(c.sourceRef)})</em>` : ''}: ${escapeHtml(c.definition)}</li>`
    )
    .join('');

  const pointsHtml = (doc.keyPoints || []).map((p) => `<li>${escapeHtml(p)}</li>`).join('');

  win.document.write(`<!doctype html>
<html>
<head>
  <title>${escapeHtml(doc.filename)} — AssistIQ Notes</title>
  <style>
    body { font-family: Georgia, serif; max-width: 760px; margin: 40px auto; color: #18181b; line-height: 1.65; padding: 0 24px; }
    h1 { font-size: 26px; margin-bottom: 4px; }
    .meta { font-family: sans-serif; font-size: 13px; color: #52525b; margin-bottom: 24px; border-bottom: 1px solid #e5e2da; padding-bottom: 12px; }
    h2 { font-family: sans-serif; font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; color: #1b4d3e; margin-top: 28px; margin-bottom: 10px; }
    ul, ol { padding-left: 20px; }
    li { margin-bottom: 8px; }
    .notes { white-space: pre-wrap; background: #f9f8f5; padding: 14px; border-left: 3px solid #1b4d3e; }
  </style>
</head>
<body>
  <h1>${escapeHtml(doc.filename)}</h1>
  <div class="meta">Subject: ${escapeHtml(doc.subject || 'General')} &middot; Exported ${new Date().toLocaleDateString()}</div>
  <h2>Executive Summary</h2>
  <p>${escapeHtml(doc.summary || 'No summary generated.')}</p>
  ${conceptsHtml ? `<h2>Key Concepts</h2><ul>${conceptsHtml}</ul>` : ''}
  ${pointsHtml ? `<h2>Key Takeaways</h2><ol>${pointsHtml}</ol>` : ''}
  ${doc.personalNotes?.trim() ? `<h2>Personal Notes</h2><div class="notes">${escapeHtml(doc.personalNotes)}</div>` : ''}
</body>
</html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 250);
}

export function exportFlashcardsToCSV(cards, filename = 'flashcards.csv') {
  const esc = (val) => `"${String(val || '').replace(/"/g, '""')}"`;
  const rows = [['Term', 'Definition', 'Subject', 'Source', 'Mastery'].map(esc).join(',')];
  cards.forEach((c) => {
    rows.push([c.term, c.definition, c.subject || 'General', c.source_ref || '', c.mastery_level || 'new'].map(esc).join(','));
  });
  downloadFile(filename, rows.join('\n'), 'text/csv;charset=utf-8');
}

export function exportFlashcardsToAnkiTSV(cards, filename = 'flashcards_anki.txt') {
  const clean = (val) => String(val || '').replace(/\t/g, ' ').replace(/\r?\n/g, '<br>');
  const lines = ['#separator:tab', '#html:true'];
  cards.forEach((c) => {
    const tag = String(c.subject || 'General').replace(/\s+/g, '_');
    lines.push(`${clean(c.term)}\t${clean(c.definition)}\t${tag}`);
  });
  downloadFile(filename, lines.join('\n'), 'text/tab-separated-values;charset=utf-8');
}
