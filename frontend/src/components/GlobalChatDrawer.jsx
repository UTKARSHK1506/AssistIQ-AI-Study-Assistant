import React, { useRef, useState } from 'react';
import { MessageSquare, Send, X, Loader2, AlertCircle } from 'lucide-react';
import { api } from '../lib/api';
import { MarkdownContent } from './AskAssistIQ';

const GENERAL_PROMPTS = [
  'What can AssistIQ help me with?',
  'Explain spaced repetition (SM-2) simply.',
  'Give me a study schedule strategy for exams.',
];

export default function GlobalChatDrawer() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  const handleSend = async (promptText = null) => {
    const text = (promptText !== null ? promptText : input).trim();
    if (!text || sending) return;
    if (promptText === null) setInput('');
    setError('');
    setSending(true);

    const userMsg = { id: `u-${Date.now()}`, role: 'user', content: text };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);

    try {
      const res = await api.sendGeneralChat(
        text,
        messages.slice(-4).map((m) => ({ role: m.role, content: m.content }))
      );
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', content: res.reply }]);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 inline-flex items-center gap-2 px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-full shadow-lg text-sm font-medium text-white cursor-pointer transition-transform hover:scale-105"
        style={{ backgroundColor: 'var(--accent)' }}
        aria-label="Open AssistIQ Assistant"
      >
        <MessageSquare className="w-5 h-5" />
        <span className="hidden sm:inline">Ask AssistIQ</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div
            className="w-full max-w-lg h-full border-l flex flex-col overflow-hidden"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
          >
            <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
                <div>
                  <span className="font-semibold text-sm block leading-none">Ask AssistIQ</span>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    General Study Assistant
                  </span>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="p-1.5 rounded border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
                aria-label="Close assistant"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 ? (
                <div className="py-10 text-center space-y-4">
                  <MessageSquare className="w-8 h-8 mx-auto" style={{ color: 'var(--accent-text)' }} />
                  <div>
                    <h3 className="font-serif-editorial text-lg font-semibold">General Study Assistant</h3>
                    <p className="text-xs mt-1 max-w-xs mx-auto" style={{ color: 'var(--text-secondary)' }}>
                      Ask any general question, or open a document to chat directly with your notes.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    {GENERAL_PROMPTS.map((p) => (
                      <button
                        key={p}
                        onClick={() => handleSend(p)}
                        className="px-3 py-1.5 rounded-md border text-xs cursor-pointer"
                        style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <div
                      className="max-w-[88%] rounded-lg px-3.5 py-2.5 border text-sm"
                      style={{
                        backgroundColor: m.role === 'user' ? 'var(--accent-soft)' : 'var(--bg-page)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      {m.role === 'user' ? m.content : <MarkdownContent content={m.content} />}
                    </div>
                  </div>
                ))
              )}

              {sending && (
                <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--accent-text)' }} />
                  Thinking...
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {error && (
              <div className="mx-4 mb-2 p-2.5 rounded border flex items-center gap-2 text-xs" style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)' }}>
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="p-3 border-t flex items-end gap-2"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask any study question..."
                className="flex-1 px-3 py-2 rounded-md border text-sm bg-transparent focus:outline-none"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
              <button
                type="submit"
                disabled={!input.trim() || sending}
                className="px-4 py-2 rounded-md text-xs font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
