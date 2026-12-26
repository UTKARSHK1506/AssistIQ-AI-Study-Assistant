const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

async function request(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || 'Unexpected server response' };
  }

  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getDashboard: () => request('/dashboard'),
  getDocuments: ({ q = '', subject = 'All', sort = 'recent' } = {}) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (subject && subject !== 'All') params.set('subject', subject);
    if (sort) params.set('sort', sort);
    return request(`/documents?${params.toString()}`);
  },
  getDocument: (id) => request(`/documents/${id}`),
  getDocumentStatus: (id) => request(`/documents/${id}/status`),
  cancelDocumentProcessing: (id) => request(`/documents/${id}/cancel`, { method: 'POST' }),
  getDocumentFileUrl: (id, download = false) => `${API_URL}/documents/${id}/file${download ? '?download=1' : ''}`,
  generateDocumentTopics: (id, force = false) =>
    request(`/documents/${id}/topics/generate`, { method: 'POST', body: JSON.stringify({ force }) }),
  getDocumentNotes: (id) => request(`/documents/${id}/notes`),
  saveDocumentNote: (id, body) => request(`/documents/${id}/notes`, { method: 'POST', body: JSON.stringify(body) }),
  deleteDocumentNote: (id, noteId) => request(`/documents/${id}/notes/${noteId}`, { method: 'DELETE' }),
  getDocumentChats: (id) => request(`/documents/${id}/chats`),
  createDocumentChat: (id, title = 'New Chat') =>
    request(`/documents/${id}/chats`, { method: 'POST', body: JSON.stringify({ title }) }),
  getDocumentChat: (id, chatId) => request(`/documents/${id}/chats/${chatId}`),
  deleteDocumentChat: (id, chatId) => request(`/documents/${id}/chats/${chatId}`, { method: 'DELETE' }),
  sendChatMessage: (id, chatId, message) =>
    request(`/documents/${id}/chats/${chatId}/messages`, { method: 'POST', body: JSON.stringify({ message }) }),
  sendGeneralChat: (message, history = []) =>
    request('/chat', { method: 'POST', body: JSON.stringify({ message, history }) }),
  uploadDocument: (formData) => request('/upload', { method: 'POST', body: formData }),
  retryDocument: (id, body = {}) => request(`/documents/${id}/retry`, { method: 'POST', body: JSON.stringify(body) }),
  generateQuiz: (id, body) => request(`/documents/${id}/generate-quiz`, { method: 'POST', body: JSON.stringify(body) }),
  updateDocument: (id, body) => request(`/documents/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteDocument: (id) => request(`/documents/${id}`, { method: 'DELETE' }),

  getFlashcards: ({ documentId, subject, dueOnly } = {}) => {
    const params = new URLSearchParams();
    if (documentId) params.set('documentId', documentId);
    if (subject && subject !== 'All') params.set('subject', subject);
    if (dueOnly) params.set('dueOnly', 'true');
    return request(`/flashcards?${params.toString()}`);
  },
  createFlashcard: (body) => request('/flashcards', { method: 'POST', body: JSON.stringify(body) }),
  reviewFlashcard: (id, rating) => request(`/flashcards/${id}/review`, { method: 'POST', body: JSON.stringify({ rating }) }),

  submitQuizAttempt: (body) => request('/submit', { method: 'POST', body: JSON.stringify(body) }),
  getAttempts: () => request('/attempts'),

  getBookmarks: () => request('/bookmarks'),
  createBookmark: (body) => request('/bookmarks', { method: 'POST', body: JSON.stringify(body) }),
  deleteBookmark: (id) => request(`/bookmarks/${id}`, { method: 'DELETE' }),

  getSubjects: () => request('/subjects'),
  createSubject: (body) => request('/subjects', { method: 'POST', body: JSON.stringify(body) }),
  deleteSubject: (id) => request(`/subjects/${id}`, { method: 'DELETE' }),

  getTasks: () => request('/tasks'),
  createTask: (body) => request('/tasks', { method: 'POST', body: JSON.stringify(body) }),
  updateTask: (id, body) => request(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteTask: (id) => request(`/tasks/${id}`, { method: 'DELETE' }),

  getFocusSessions: () => request('/focus-sessions'),
  createFocusSession: (body) => request('/focus-sessions', { method: 'POST', body: JSON.stringify(body) }),

  getAnalytics: () => request('/analytics'),
};
