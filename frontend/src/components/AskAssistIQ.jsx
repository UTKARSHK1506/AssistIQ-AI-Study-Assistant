import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Plus, Trash2, Send, Loader2, AlertCircle } from 'lucide-react';
import { api } from '../lib/api';
import MermaidDiagram from './MermaidDiagram';

const SUGGESTED_PROMPTS = [
  'Explain this topic simply.',
  'Give me a real-world example.',
  'Explain this in greater detail.',
  'Compare these concepts.',
  'Generate additional revision notes.',
];

function formatInline(text) {
  const parts = String(text || '').split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={i}
          className="px-1 py-0.5 rounded font-mono-num text-[12px]"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export function MarkdownContent({ content }) {
  // Normalize bare Mermaid blocks (e.g. "flowchart TD\n...") into fenced ```mermaid blocks
  const normalized = String(content || '').replace(
    /(^|\n)((?:flowchart\s+(?:TD|TB|LR|RL|BT)|graph\s+(?:TD|TB|LR|RL|BT)|sequenceDiagram|stateDiagram(?:-v2)?|classDiagram|erDiagram)\b[\s\S]*?)(?=\n\s*\n|\n\*|$)/g,
    (match, prefix, code) => {
      if (match.includes('```')) return match;
      return `${prefix}\`\`\`mermaid\n${code.trim()}\n\`\`\``;
    }
  );
  const blocks = normalized.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2.5 text-sm leading-relaxed">
      {blocks.map((block, bIdx) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          if (/^```mermaid\b/i.test(block)) {
            const mmdCode = block.replace(/^```mermaid\s*/i, '').replace(/```$/, '').trim();
            return <MermaidDiagram key={bIdx} code={mmdCode} />;
          }
          const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\r?\n/, '');
          return (
            <pre
              key={bIdx}
              className="p-3 rounded-md border overflow-x-auto text-xs font-mono-num"
              style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)' }}
            >
              <code>{inner.trim()}</code>
            </pre>
          );
        }

        const lines = block.split(/\r?\n/);
        const elements = [];
        let i = 0;

        while (i < lines.length) {
          const line = lines[i].trim();
          if (!line) {
            i++;
            continue;
          }

          // Markdown table detection
          if (line.startsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
            const headers = line
              .split('|')
              .slice(1, -1)
              .map((h) => h.trim());
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].trim().startsWith('|')) {
              rows.push(
                lines[i]
                  .trim()
                  .split('|')
                  .slice(1, -1)
                  .map((c) => c.trim())
              );
              i++;
            }
            elements.push(
              <div key={`tbl-${bIdx}-${i}`} className="overflow-x-auto my-2">
                <table className="w-full text-xs border-collapse border" style={{ borderColor: 'var(--border-subtle)' }}>
                  <thead>
                    <tr style={{ backgroundColor: 'var(--bg-subtle)' }}>
                      {headers.map((h, hi) => (
                        <th key={hi} className="px-3 py-2 text-left font-semibold border" style={{ borderColor: 'var(--border-subtle)' }}>
                          {formatInline(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, ri) => (
                      <tr key={ri}>
                        {r.map((cell, ci) => (
                          <td key={ci} className="px-3 py-2 border align-top" style={{ borderColor: 'var(--border-subtle)' }}>
                            {formatInline(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
            continue;
          }

          // Headings
          if (/^#{1,3}\s+/.test(line)) {
            const text = line.replace(/^#{1,3}\s+/, '');
            elements.push(
              <h4 key={`h-${bIdx}-${i}`} className="font-semibold text-sm pt-1">
                {formatInline(text)}
              </h4>
            );
            i++;
            continue;
          }

          // Bullet list
          if (/^[-*•]\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
              items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
              i++;
            }
            elements.push(
              <ul key={`ul-${bIdx}-${i}`} className="list-disc pl-5 space-y-1">
                {items.map((it, ii) => (
                  <li key={ii}>{formatInline(it)}</li>
                ))}
              </ul>
            );
            continue;
          }

          // Numbered list
          if (/^\d+[.)]\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
              items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
              i++;
            }
            elements.push(
              <ol key={`ol-${bIdx}-${i}`} className="list-decimal pl-5 space-y-1">
                {items.map((it, ii) => (
                  <li key={ii}>{formatInline(it)}</li>
                ))}
              </ol>
            );
            continue;
          }

          elements.push(<p key={`p-${bIdx}-${i}`}>{formatInline(line)}</p>);
          i++;
        }

        return <React.Fragment key={bIdx}>{elements}</React.Fragment>;
      })}
    </div>
  );
}

export default function AskAssistIQ({ documentId, documentTitle }) {
  const [conversations, setConversations] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loadingChats, setLoadingChats] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  const loadConversations = async (selectId = null) => {
    setLoadingChats(true);
    try {
      const list = await api.getDocumentChats(documentId);
      setConversations(list);
      const targetId = selectId || (list[0]?.id ?? null);
      if (targetId) {
        setActiveChatId(targetId);
        const detail = await api.getDocumentChat(documentId, targetId);
        setMessages(detail.messages || []);
      } else {
        setActiveChatId(null);
        setMessages([]);
      }
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingChats(false);
    }
  };

  useEffect(() => {
    loadConversations();
  }, [documentId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleNewChat = async () => {
    setError('');
    try {
      const created = await api.createDocumentChat(documentId, 'New Chat');
      setConversations((prev) => [{ ...created, message_count: 0 }, ...prev]);
      setActiveChatId(created.id);
      setMessages([]);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSelectChat = async (chatId) => {
    setError('');
    setActiveChatId(chatId);
    try {
      const detail = await api.getDocumentChat(documentId, chatId);
      setMessages(detail.messages || []);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteChat = async (chatId, e) => {
    e.stopPropagation();
    try {
      await api.deleteDocumentChat(documentId, chatId);
      const remaining = conversations.filter((c) => c.id !== chatId);
      setConversations(remaining);
      if (activeChatId === chatId) {
        if (remaining[0]) {
          handleSelectChat(remaining[0].id);
        } else {
          setActiveChatId(null);
          setMessages([]);
        }
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSend = async (promptText = null) => {
    const text = (promptText !== null ? promptText : input).trim();
    if (!text || sending) return;
    if (text.length > 4000) {
      setError('Message exceeds 4,000 character limit.');
      return;
    }

    setSending(true);
    setError('');
    if (promptText === null) setInput('');

    try {
      let chatId = activeChatId;
      if (!chatId) {
        const created = await api.createDocumentChat(documentId, 'New Chat');
        chatId = created.id;
        setActiveChatId(chatId);
        setConversations((prev) => [{ ...created, message_count: 0 }, ...prev]);
      }

      const optimisticUser = {
        id: `tmp-${Date.now()}`,
        role: 'user',
        content: text,
        source_refs: [],
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);

      const res = await api.sendChatMessage(documentId, chatId, text);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        res.userMessage,
        res.assistantMessage,
      ]);

      setConversations((prev) =>
        prev.map((c) => (c.id === chatId ? { ...c, title: res.conversationTitle || c.title, updated_at: new Date().toISOString() } : c))
      );
    } catch (err) {
      setError(err.message);
      setMessages((prev) => prev.filter((m) => !String(m.id).startsWith('tmp-')));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Conversation History Sidebar */}
      <aside className="lg:col-span-3 rounded-lg border p-4 space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <button
          onClick={handleNewChat}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium text-white cursor-pointer"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <Plus className="w-3.5 h-3.5" /> New Chat
        </button>

        <div className="text-[11px] font-semibold uppercase tracking-wider pt-1" style={{ color: 'var(--text-muted)' }}>
          Conversations ({conversations.length})
        </div>

        {loadingChats ? (
          <div className="h-20 rounded bg-[var(--bg-subtle)] animate-pulse" />
        ) : conversations.length === 0 ? (
          <p className="text-xs py-2" style={{ color: 'var(--text-muted)' }}>
            No conversations yet. Ask a question below to start.
          </p>
        ) : (
          <div className="space-y-1 max-h-80 overflow-y-auto">
            {conversations.map((c) => {
              const active = c.id === activeChatId;
              return (
                <div
                  key={c.id}
                  onClick={() => handleSelectChat(c.id)}
                  className="px-2.5 py-2 rounded text-xs flex items-center justify-between gap-2 cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                  }}
                >
                  <span className="truncate font-medium">{c.title}</span>
                  <button
                    onClick={(e) => handleDeleteChat(c.id, e)}
                    className="p-1 opacity-60 hover:opacity-100 shrink-0 cursor-pointer"
                    aria-label="Delete conversation"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </aside>

      {/* Main Chat Panel */}
      <section
        className="lg:col-span-9 rounded-lg border flex flex-col"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', minHeight: '540px', maxHeight: '72vh' }}
      >
        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="py-10 text-center space-y-4 max-w-lg mx-auto">
              <MessageSquare className="w-8 h-8 mx-auto" style={{ color: 'var(--accent-text)' }} />
              <div>
                <h2 className="font-serif-editorial text-xl font-semibold">Ask AssistIQ</h2>
                <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Ask questions about <strong>{documentTitle}</strong>. Answers cite source pages or slides and clearly separate document facts from general explanations.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {SUGGESTED_PROMPTS.map((p) => (
                  <button
                    key={p}
                    onClick={() => handleSend(p)}
                    disabled={sending}
                    className="px-3 py-1.5 rounded-md border text-xs cursor-pointer hover:opacity-90"
                    style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <div key={m.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div
                    className="max-w-[88%] rounded-lg px-4 py-3 border"
                    style={{
                      backgroundColor: isUser ? 'var(--accent-soft)' : 'var(--bg-page)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {isUser ? (
                      <p className="text-sm whitespace-pre-wrap">{m.content}</p>
                    ) : (
                      <MarkdownContent content={m.content} />
                    )}

                    {!isUser && m.source_refs?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-3 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                        {m.source_refs.map((ref, idx) => (
                          <span
                            key={idx}
                            className="text-[11px] font-mono-num px-1.5 py-0.5 rounded"
                            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                          >
                            {ref}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="text-[10px] mt-1 px-1" style={{ color: 'var(--text-muted)' }}>
                    {m.created_at ? new Date(m.created_at + (m.created_at.includes('Z') ? '' : 'Z')).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                  </span>
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--accent-text)' }} />
              AssistIQ is searching the document and composing a response...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Error Banner */}
        {error && (
          <div className="mx-4 mb-2 p-2.5 rounded border flex items-center gap-2 text-xs" style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)' }}>
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Quick Prompts Strip (when chat has messages) */}
        {messages.length > 0 && (
          <div className="px-4 py-2 border-t flex gap-1.5 overflow-x-auto" style={{ borderColor: 'var(--border-subtle)' }}>
            {SUGGESTED_PROMPTS.map((p) => (
              <button
                key={p}
                onClick={() => handleSend(p)}
                disabled={sending}
                className="px-2.5 py-1 rounded border text-[11px] whitespace-nowrap cursor-pointer"
                style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                {p}
              </button>
            ))}
          </div>
        )}

        {/* Input Box */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="p-3 border-t flex items-end gap-2"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            rows={2}
            maxLength={4000}
            placeholder="Ask a question about this document (Enter to send, Shift+Enter for new line)..."
            className="flex-1 px-3 py-2 rounded-md border text-sm bg-transparent resize-none focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <button
            type="submit"
            disabled={!input.trim() || sending}
            className="px-4 py-2.5 rounded-md text-xs font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </section>
    </div>
  );
}

