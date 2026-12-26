require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');
const util = require('util');

const { run, get, all, initDatabase } = require('./db');
const {
  processDocumentWithAI,
  generateQuizWithAI,
  cleanAcademicText,
  computeContentHash,
  getPipelineConfig,
  chatWithDocumentAI,
  chatGeneralAI,
  detectPromptInjection,
} = require('./ai');

const execFileAsync = util.promisify(execFile);

const STORAGE_DIR = path.join(__dirname, 'storage', 'uploads');
fs.mkdirSync(STORAGE_DIR, { recursive: true });

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);

const ALLOWED_ORIGINS = new Set(
  (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || ALLOWED_ORIGINS.has(origin)) return cb(null, true);
      return cb(new Error('Origin not allowed by CORS'));
    },
  })
);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '5mb' }));

function parsePositiveId(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function validateFileMagicBytes(ext, buffer) {
  if (!buffer || buffer.length < 4) return false;
  if (ext === '.pdf') return buffer.slice(0, 4).toString('ascii') === '%PDF';
  if (ext === '.docx' || ext === '.pptx') return buffer[0] === 0x50 && buffer[1] === 0x4b; // PK zip header
  if (ext === '.png') return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  if (ext === '.jpg' || ext === '.jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8;
  if (ext === '.webp') return buffer.slice(0, 4).toString('ascii') === 'RIFF';
  return true; // .txt, .md
}

function getOwnerId(req) {
  return req.user?.id ? String(req.user.id) : 'local';
}

function assertOwnership(doc, req) {
  const ownerId = getOwnerId(req);
  return !doc.owner_id || doc.owner_id === ownerId;
}

const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.AI_RATE_LIMIT_MAX) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : ipKeyGenerator(req.ip)),
  handler: (req, res) => {
    const resetHeader = res.getHeader('RateLimit-Reset');
    res.status(429).json({
      error: 'Too many AI processing requests from this client. Please wait before trying again.',
      retryAfterSeconds: Number(resetHeader) || 60,
    });
  },
});

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.pptx', '.txt', '.md', '.png', '.jpg', '.jpeg', '.webp']);
const ALLOWED_MIME_MAP = {
  '.pdf': ['application/pdf'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/octet-stream'],
  '.pptx': ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/octet-stream'],
  '.txt': ['text/plain', 'application/octet-stream'],
  '.md': ['text/markdown', 'text/plain', 'application/octet-stream'],
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.webp': ['image/webp'],
};
const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return cb(new Error(`Unsupported file type "${ext}". Allowed: PDF, DOCX, PPTX, TXT, MD, PNG, JPG, WEBP.`));
    }
    const allowedMimes = ALLOWED_MIME_MAP[ext] || [];
    if (file.mimetype && allowedMimes.length && !allowedMimes.includes(file.mimetype.toLowerCase())) {
      return cb(new Error(`Invalid MIME type "${file.mimetype}" for ${ext} file.`));
    }
    cb(null, true);
  },
});

function safeJsonParse(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
}

function sanitizeFilename(name) {
  return path.basename(String(name || 'Untitled.txt')).replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
}

function countPages(text) {
  const matches = String(text || '').match(/\[(?:Page|Slide) \d+\]/g);
  return matches ? matches.length : 1;
}

function computeSM2(card, rating) {
  // rating: 0 = Again (Difficult), 1 = Hard, 2 = Good, 3 = Easy (Known)
  const qMap = { 0: 1, 1: 3, 2: 4, 3: 5 };
  const q = qMap[rating] ?? 4;

  let ef = Number(card.ease_factor) || 2.5;
  let reps = Number(card.repetitions) || 0;
  let interval = Number(card.interval_days) || 0;

  if (q < 3) {
    reps = 0;
    interval = 1;
  } else {
    if (reps === 0) interval = 1;
    else if (reps === 1) interval = 6;
    else interval = Math.round(interval * ef);
    reps += 1;
  }

  ef = ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  if (ef < 1.3) ef = 1.3;

  const due = new Date();
  due.setDate(due.getDate() + interval);
  const dueDate = due.toISOString().slice(0, 10);

  let mastery = 'learning';
  if (reps === 0 || rating === 0) mastery = 'difficult';
  else if (reps >= 3 && interval >= 14) mastery = 'mastered';
  else if (reps >= 1) mastery = 'reviewing';

  return {
    ease_factor: Number(ef.toFixed(2)),
    interval_days: interval,
    repetitions: reps,
    due_date: dueDate,
    mastery_level: mastery,
  };
}

async function saveGeneratedArtifacts(docId, subject, aiResult) {
  // Save flashcards to normalized table
  await run('DELETE FROM flashcards WHERE document_id = ?', [docId]);
  for (const fc of aiResult.flashcards || []) {
    if (fc && fc.term && fc.definition) {
      await run(
        `INSERT INTO flashcards (document_id, subject, term, definition, source_ref) VALUES (?, ?, ?, ?, ?)`,
        [docId, subject || 'General', String(fc.term), String(fc.definition), String(fc.sourceRef || '')]
      );
    }
  }

  // Save quiz questions
  await run('DELETE FROM questions WHERE document_id = ?', [docId]);
  for (const q of aiResult.quiz || []) {
    if (q && q.question && Array.isArray(q.options)) {
      await run(
        `INSERT INTO questions (document_id, question, options, correctIndex, difficulty, explanation, topic, source_ref)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          docId,
          String(q.question),
          JSON.stringify(q.options),
          Number(q.correctIndex) || 0,
          String(q.difficulty || 'medium'),
          String(q.explanation || ''),
          String(q.topic || subject || 'General'),
          String(q.sourceRef || ''),
        ]
      );
    }
  }

  // Auto-create subject in planner if it doesn't exist
  if (subject && subject !== 'General') {
    await run(`INSERT OR IGNORE INTO subjects (name) VALUES (?)`, [subject]);
  }
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// Dashboard summary
app.get('/api/dashboard', async (req, res, next) => {
  try {
    const recentDocs = await all(`
      SELECT id, filename, subject, status, file_type, page_count, summary, created_at, last_opened_at
      FROM documents
      ORDER BY COALESCE(last_opened_at, created_at) DESC
      LIMIT 5
    `);

    const dueFlashcardsRow = await get(`
      SELECT COUNT(*) as count FROM flashcards WHERE due_date <= date('now')
    `);

    const upcomingTasks = await all(`
      SELECT t.*, s.name as subject_name, s.color as subject_color
      FROM study_tasks t
      LEFT JOIN subjects s ON t.subject_id = s.id
      WHERE t.status != 'completed'
      ORDER BY CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END, t.due_date ASC,
               CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END
      LIMIT 6
    `);

    const recentAttempts = await all(`
      SELECT a.*, d.filename, d.subject
      FROM attempts a
      JOIN documents d ON a.document_id = d.id
      ORDER BY a.created_at DESC
      LIMIT 5
    `);

    const todayFocus = await get(`
      SELECT COALESCE(SUM(duration_minutes), 0) as minutes
      FROM focus_sessions
      WHERE session_type = 'focus' AND date(completed_at) = date('now')
    `);

    const todayReviews = await get(`
      SELECT COUNT(*) as count FROM flashcard_reviews WHERE date(reviewed_at) = date('now')
    `);

    const todayAttempts = await get(`
      SELECT COUNT(*) as count FROM attempts WHERE date(created_at) = date('now')
    `);

    // Weekly activity (last 7 days)
    const weeklyRows = await all(`
      SELECT day, SUM(minutes) as focus_minutes, SUM(reviews) as reviews, SUM(quizzes) as quizzes
      FROM (
        SELECT date(completed_at) as day, duration_minutes as minutes, 0 as reviews, 0 as quizzes
        FROM focus_sessions WHERE session_type = 'focus' AND date(completed_at) >= date('now', '-6 days')
        UNION ALL
        SELECT date(reviewed_at) as day, 0 as minutes, 1 as reviews, 0 as quizzes
        FROM flashcard_reviews WHERE date(reviewed_at) >= date('now', '-6 days')
        UNION ALL
        SELECT date(created_at) as day, 0 as minutes, 0 as reviews, 1 as quizzes
        FROM attempts WHERE date(created_at) >= date('now', '-6 days')
      )
      GROUP BY day
      ORDER BY day ASC
    `);

    // Calculate streak from active days
    const activeDaysRows = await all(`
      SELECT DISTINCT day FROM (
        SELECT date(completed_at) as day FROM focus_sessions
        UNION SELECT date(reviewed_at) as day FROM flashcard_reviews
        UNION SELECT date(created_at) as day FROM attempts
        UNION SELECT date(created_at) as day FROM documents
      ) WHERE day IS NOT NULL ORDER BY day DESC
    `);
    const activeSet = new Set(activeDaysRows.map((r) => r.day));
    let streak = 0;
    const cursor = new Date();
    // If today has no activity yet, check starting from yesterday
    const todayStr = cursor.toISOString().slice(0, 10);
    if (!activeSet.has(todayStr)) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (activeSet.has(cursor.toISOString().slice(0, 10))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    res.json({
      recentDocs,
      dueFlashcardsCount: dueFlashcardsRow?.count || 0,
      upcomingTasks,
      recentAttempts,
      todayActivity: {
        focusMinutes: todayFocus?.minutes || 0,
        flashcardReviews: todayReviews?.count || 0,
        quizzesTaken: todayAttempts?.count || 0,
      },
      streak,
      weeklyActivity: weeklyRows,
    });
  } catch (err) {
    next(err);
  }
});

// Document Library list
app.get('/api/documents', async (req, res, next) => {
  try {
    const { q = '', subject = '', sort = 'recent' } = req.query;
    const where = [];
    const params = [];

    if (q.trim()) {
      where.push('(d.filename LIKE ? OR d.summary LIKE ? OR d.text_content LIKE ? OR d.tags LIKE ?)');
      const like = `%${q.trim()}%`;
      params.push(like, like, like, like);
    }
    if (subject && subject !== 'All') {
      where.push('d.subject = ?');
      params.push(subject);
    }

    const orderMap = {
      recent: 'COALESCE(d.last_opened_at, d.created_at) DESC',
      date: 'd.created_at DESC',
      title: 'd.filename COLLATE NOCASE ASC',
    };
    const orderBy = orderMap[sort] || orderMap.recent;
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const docs = await all(
      `SELECT d.id, d.filename, d.subject, d.tags, d.status, d.progress_message, d.error_message, d.file_type, d.file_size,
              d.page_count, d.summary, d.created_at, d.last_opened_at,
              (SELECT COUNT(*) FROM flashcards f WHERE f.document_id = d.id) as flashcard_count,
              (SELECT COUNT(*) FROM questions q WHERE q.document_id = d.id) as question_count,
              (SELECT ROUND(AVG(CAST(a.score AS FLOAT) / NULLIF(a.total_questions, 0) * 100))
               FROM attempts a WHERE a.document_id = d.id) as avg_score
       FROM documents d
       ${whereSql}
       ORDER BY ${orderBy}`,
      params
    );

    res.json(
      docs.map((d) => ({
        ...d,
        tags: safeJsonParse(d.tags, []),
      }))
    );
  } catch (err) {
    next(err);
  }
});

// Single Document Workspace payload (never leaks filesystem paths)
app.get('/api/documents/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const doc = await get('SELECT * FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    await run('UPDATE documents SET last_opened_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);

    const questions = await all('SELECT * FROM questions WHERE document_id = ? ORDER BY id ASC', [id]);
    const flashcards = await all('SELECT * FROM flashcards WHERE document_id = ? ORDER BY id ASC', [id]);
    const attempts = await all('SELECT * FROM attempts WHERE document_id = ? ORDER BY created_at DESC', [id]);
    const bookmarks = await all('SELECT * FROM bookmarks WHERE document_id = ? ORDER BY created_at DESC', [id]);
    const notes = await all('SELECT id, document_id, topic_title, content, created_at, updated_at FROM document_notes WHERE document_id = ? ORDER BY updated_at DESC', [id]);

    const safeFilePath = doc.stored_filename ? path.join(STORAGE_DIR, path.basename(doc.stored_filename)) : null;
    const hasOriginalFile = Boolean(safeFilePath && fs.existsSync(safeFilePath));

    res.json({
      id: doc.id,
      documentId: doc.id,
      filename: doc.filename,
      subject: doc.subject || 'General',
      tags: safeJsonParse(doc.tags, []),
      status: doc.status || 'completed',
      progress_message: doc.progress_message || '',
      error_message: doc.error_message,
      file_type: doc.file_type || 'txt',
      mime_type: doc.mime_type || 'text/plain',
      hasOriginalFile,
      file_size: doc.file_size || 0,
      page_count: doc.page_count || countPages(doc.text_content),
      text_content: doc.text_content || '',
      summary: doc.summary || '',
      quickSummary: safeJsonParse(doc.quick_summary, null),
      topicExplanations: safeJsonParse(doc.topic_explanations, []),
      summarySections: safeJsonParse(doc.summary_sections, []),
      keyPoints: safeJsonParse(doc.key_points, []),
      keyConcepts: safeJsonParse(doc.key_concepts, []),
      personalNotes: doc.personal_notes || '',
      notes,
      created_at: doc.created_at,
      last_opened_at: doc.last_opened_at,
      flashcards,
      quiz: questions.map((q) => ({
        id: q.id,
        question: q.question,
        options: safeJsonParse(q.options, []),
        correctIndex: q.correctIndex,
        difficulty: q.difficulty || 'medium',
        explanation: q.explanation || '',
        topic: q.topic || 'General',
        sourceRef: q.source_ref || '',
      })),
      attempts: attempts.map((a) => ({
        ...a,
        answers: safeJsonParse(a.answers_json, []),
      })),
      bookmarks,
    });
  } catch (err) {
    next(err);
  }
});

// Secure original document stream / download endpoint
app.get('/api/documents/:id/file', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const doc = await get('SELECT id, filename, stored_filename, mime_type, file_type, owner_id FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    if (!doc.stored_filename) {
      return res.status(404).json({ error: 'Original file not persisted for this document.', fallbackAvailable: true });
    }

    const safePath = path.join(STORAGE_DIR, path.basename(doc.stored_filename));
    if (!fs.existsSync(safePath)) {
      return res.status(404).json({ error: 'Original file is missing from storage.', fallbackAvailable: true });
    }

    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${disposition}; filename="${sanitizeFilename(doc.filename)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    fs.createReadStream(safePath).pipe(res);
  } catch (err) {
    next(err);
  }
});

// On-demand topic explanation generation (prevents duplicate calls when topics already exist)
app.post('/api/documents/:id/topics/generate', aiRateLimiter, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const force = Boolean(req.body?.force);
    const doc = await get('SELECT * FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    const existingTopics = safeJsonParse(doc.topic_explanations, []);
    const existingQuick = safeJsonParse(doc.quick_summary, null);
    if (!force && existingTopics.length > 0 && existingQuick) {
      return res.json({ quickSummary: existingQuick, topicExplanations: existingTopics, cached: true });
    }

    if (!doc.text_content || !doc.text_content.trim()) {
      return res.status(400).json({ error: 'No document text available for topic generation.' });
    }

    const aiResult = await processDocumentWithAI(doc.text_content, { difficulty: 'medium', questionCount: 5 });
    await run(
      `UPDATE documents
       SET quick_summary = ?, topic_explanations = ?, summary = COALESCE(NULLIF(summary, ''), ?),
           summary_sections = ?, key_concepts = ?
       WHERE id = ?`,
      [
        JSON.stringify(aiResult.quickSummary || {}),
        JSON.stringify(aiResult.topicExplanations || []),
        aiResult.summary || '',
        JSON.stringify(aiResult.summarySections || []),
        JSON.stringify(aiResult.keyConcepts || []),
        id,
      ]
    );

    res.json({
      quickSummary: aiResult.quickSummary,
      topicExplanations: aiResult.topicExplanations,
      cached: false,
    });
  } catch (err) {
    next(err);
  }
});

// Topic-linked Personal Notes CRUD
app.get('/api/documents/:id/notes', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const doc = await get('SELECT id, owner_id FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    const notes = await all(
      'SELECT id, document_id, topic_title, content, created_at, updated_at FROM document_notes WHERE document_id = ? ORDER BY updated_at DESC',
      [id]
    );
    res.json(notes);
  } catch (err) {
    next(err);
  }
});

app.post('/api/documents/:id/notes', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const doc = await get('SELECT id, owner_id FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    const topicTitle = String(req.body?.topicTitle || 'General').trim() || 'General';
    const content = String(req.body?.content || '');
    const ownerId = getOwnerId(req);

    if (req.body?.noteId) {
      await run(
        `UPDATE document_notes SET topic_title = ?, content = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND document_id = ?`,
        [topicTitle, content, Number(req.body.noteId), id]
      );
      const updated = await get('SELECT id, document_id, topic_title, content, created_at, updated_at FROM document_notes WHERE id = ?', [Number(req.body.noteId)]);
      if (topicTitle === 'General') {
        await run('UPDATE documents SET personal_notes = ? WHERE id = ?', [content, id]);
      }
      return res.json(updated);
    }

    const existing = await get('SELECT id FROM document_notes WHERE document_id = ? AND topic_title = ?', [id, topicTitle]);
    if (existing) {
      await run(`UPDATE document_notes SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [content, existing.id]);
      if (topicTitle === 'General') {
        await run('UPDATE documents SET personal_notes = ? WHERE id = ?', [content, id]);
      }
      const updated = await get('SELECT id, document_id, topic_title, content, created_at, updated_at FROM document_notes WHERE id = ?', [existing.id]);
      return res.json(updated);
    }

    const r = await run(
      `INSERT INTO document_notes (document_id, topic_title, content, owner_id) VALUES (?, ?, ?, ?)`,
      [id, topicTitle, content, ownerId]
    );
    if (topicTitle === 'General') {
      await run('UPDATE documents SET personal_notes = ? WHERE id = ?', [content, id]);
    }
    const created = await get('SELECT id, document_id, topic_title, content, created_at, updated_at FROM document_notes WHERE id = ?', [r.lastID]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

app.delete('/api/documents/:id/notes/:noteId', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const doc = await get('SELECT id, owner_id FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    await run('DELETE FROM document_notes WHERE id = ? AND document_id = ?', [Number(req.params.noteId), id]);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// General AssistIQ Chat endpoint (for main screens outside a specific document)
app.post('/api/chat', aiRateLimiter, async (req, res, next) => {
  try {
    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!rawMessage) return res.status(400).json({ error: 'Message cannot be empty.' });
    if (rawMessage.length > 4000) {
      return res.status(400).json({ error: 'Message is too long (maximum 4,000 characters).' });
    }
    if (detectPromptInjection(rawMessage)) {
      return res.status(400).json({
        error: 'Message blocked by prompt-injection safeguard. Please ask a study question.',
      });
    }

    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-4) : [];
    const result = await chatGeneralAI({ message: rawMessage, history });
    res.json({ reply: result.reply });
  } catch (err) {
    if (err.message?.includes('Groq') || err.message?.includes('rate limit')) {
      return res.status(502).json({ error: err.message });
    }
    next(err);
  }
});

// Document-Aware Chat ("Ask AssistIQ") endpoints
app.get('/api/documents/:id/chats', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid document ID' });
    const doc = await get('SELECT id, owner_id FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    const convs = await all(
      `SELECT c.id, c.document_id, c.title, c.created_at, c.updated_at,
              (SELECT COUNT(*) FROM chat_messages m WHERE m.conversation_id = c.id) as message_count
       FROM chat_conversations c
       WHERE c.document_id = ? AND c.owner_id = ?
       ORDER BY c.updated_at DESC, c.id DESC`,
      [id, getOwnerId(req)]
    );
    res.json(convs);
  } catch (err) {
    next(err);
  }
});

app.post('/api/documents/:id/chats', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid document ID' });
    const doc = await get('SELECT id, owner_id FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    const title = String(req.body?.title || 'New Chat').trim().slice(0, 80) || 'New Chat';
    const ownerId = getOwnerId(req);
    const r = await run(
      `INSERT INTO chat_conversations (document_id, title, owner_id) VALUES (?, ?, ?)`,
      [id, title, ownerId]
    );
    const created = await get('SELECT id, document_id, title, created_at, updated_at FROM chat_conversations WHERE id = ?', [r.lastID]);
    res.status(201).json({ ...created, messages: [] });
  } catch (err) {
    next(err);
  }
});

app.get('/api/documents/:id/chats/:chatId', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id);
    const chatId = parsePositiveId(req.params.chatId);
    if (!id || !chatId) return res.status(400).json({ error: 'Invalid ID' });

    const doc = await get('SELECT id, owner_id FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    const conv = await get(
      'SELECT id, document_id, title, owner_id, created_at, updated_at FROM chat_conversations WHERE id = ? AND document_id = ?',
      [chatId, id]
    );
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });
    if (conv.owner_id !== getOwnerId(req)) return res.status(403).json({ error: 'Access denied' });

    const messages = await all(
      'SELECT id, conversation_id, role, content, source_refs, created_at FROM chat_messages WHERE conversation_id = ? ORDER BY id ASC',
      [chatId]
    );
    res.json({
      id: conv.id,
      document_id: conv.document_id,
      title: conv.title,
      created_at: conv.created_at,
      updated_at: conv.updated_at,
      messages: messages.map((m) => ({
        ...m,
        source_refs: safeJsonParse(m.source_refs, []),
      })),
    });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/documents/:id/chats/:chatId', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id);
    const chatId = parsePositiveId(req.params.chatId);
    if (!id || !chatId) return res.status(400).json({ error: 'Invalid ID' });

    const doc = await get('SELECT id, owner_id FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    const conv = await get('SELECT id, owner_id FROM chat_conversations WHERE id = ? AND document_id = ?', [chatId, id]);
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });
    if (conv.owner_id !== getOwnerId(req)) return res.status(403).json({ error: 'Access denied' });

    await run('DELETE FROM chat_messages WHERE conversation_id = ?', [chatId]);
    await run('DELETE FROM chat_conversations WHERE id = ?', [chatId]);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

app.post('/api/documents/:id/chats/:chatId/messages', aiRateLimiter, async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id);
    const chatId = parsePositiveId(req.params.chatId);
    if (!id || !chatId) return res.status(400).json({ error: 'Invalid ID' });

    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!rawMessage) return res.status(400).json({ error: 'Message cannot be empty.' });
    if (rawMessage.length > 4000) {
      return res.status(400).json({ error: 'Message is too long (maximum 4,000 characters).' });
    }
    if (detectPromptInjection(rawMessage)) {
      return res.status(400).json({
        error: 'Message blocked by prompt-injection safeguard. Please ask a question about the document.',
      });
    }

    const doc = await get('SELECT id, filename, subject, text_content, owner_id FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });
    if (!doc.text_content || !doc.text_content.trim()) {
      return res.status(400).json({ error: 'This document has no extracted text to chat about.' });
    }

    const conv = await get('SELECT id, title, owner_id FROM chat_conversations WHERE id = ? AND document_id = ?', [chatId, id]);
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });
    if (conv.owner_id !== getOwnerId(req)) return res.status(403).json({ error: 'Access denied' });

    const history = await all(
      'SELECT role, content FROM chat_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 6',
      [chatId]
    );
    history.reverse();

    const userInsert = await run(
      `INSERT INTO chat_messages (conversation_id, role, content, source_refs) VALUES (?, 'user', ?, '[]')`,
      [chatId, rawMessage]
    );

    const aiReply = await chatWithDocumentAI({ doc, message: rawMessage, history });

    const assistantInsert = await run(
      `INSERT INTO chat_messages (conversation_id, role, content, source_refs) VALUES (?, 'assistant', ?, ?)`,
      [chatId, aiReply.reply, JSON.stringify(aiReply.sourceRefs || [])]
    );

    const nextTitle = conv.title === 'New Chat' ? rawMessage.slice(0, 56) + (rawMessage.length > 56 ? '…' : '') : conv.title;
    await run(`UPDATE chat_conversations SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [nextTitle, chatId]);

    const userMessage = await get('SELECT id, conversation_id, role, content, source_refs, created_at FROM chat_messages WHERE id = ?', [userInsert.lastID]);
    const assistantMessage = await get('SELECT id, conversation_id, role, content, source_refs, created_at FROM chat_messages WHERE id = ?', [assistantInsert.lastID]);

    res.json({
      userMessage: { ...userMessage, source_refs: [] },
      assistantMessage: { ...assistantMessage, source_refs: aiReply.sourceRefs || [] },
      conversationTitle: nextTitle,
    });
  } catch (err) {
    if (err.message?.includes('Groq') || err.message?.includes('rate limit')) {
      return res.status(502).json({ error: err.message });
    }
    next(err);
  }
});

// Track active background extraction/AI jobs for cancellation
const activeJobs = new Map();

// Async background AI pipeline runner with SHA-256 cache write
async function runDocumentPipeline(
  docId,
  extractedText,
  subjectInput,
  { difficulty = 'medium', questionCount = 5, ownerId = 'local', contentHash = null } = {}
) {
  const cfg = getPipelineConfig();
  const hash = contentHash || computeContentHash(cleanAcademicText(extractedText));

  try {
    const aiResult = await processDocumentWithAI(extractedText, {
      difficulty,
      questionCount,
      onProgress: async (msg) => {
        if (activeJobs.get(docId)?.cancelled) {
          throw new Error('Processing cancelled by user.');
        }
        await run(`UPDATE documents SET progress_message = ? WHERE id = ?`, [`AI Analysis · ${msg}`, docId]);
      },
    });

    const finalSubject = subjectInput && subjectInput !== 'General' ? subjectInput : aiResult.subject || 'General';

    await run(
      `UPDATE documents
       SET subject = ?, summary = ?, quick_summary = ?, topic_explanations = ?, summary_sections = ?, key_points = ?, key_concepts = ?, flashcards = ?,
           status = 'completed', progress_message = '', error_message = NULL,
           content_hash = ?, model_id = ?, prompt_version = ?, processing_version = ?, owner_id = ?
       WHERE id = ?`,
      [
        finalSubject,
        aiResult.summary,
        JSON.stringify(aiResult.quickSummary || {}),
        JSON.stringify(aiResult.topicExplanations || []),
        JSON.stringify(aiResult.summarySections || []),
        JSON.stringify(aiResult.keyPoints),
        JSON.stringify(aiResult.keyConcepts),
        JSON.stringify(aiResult.flashcards),
        hash,
        cfg.modelId,
        cfg.promptVersion,
        cfg.processingVersion,
        ownerId,
        docId,
      ]
    );

    await saveGeneratedArtifacts(docId, finalSubject, aiResult);

    // Only cache complete, non-empty results
    if (aiResult.summary && Array.isArray(aiResult.quiz) && aiResult.quiz.length > 0) {
      const cachePayload = {
        subject: finalSubject,
        summary: aiResult.summary,
        quickSummary: aiResult.quickSummary || {},
        topicExplanations: aiResult.topicExplanations || [],
        summarySections: aiResult.summarySections || [],
        keyPoints: aiResult.keyPoints || [],
        keyConcepts: aiResult.keyConcepts || [],
        flashcards: aiResult.flashcards || [],
        quiz: aiResult.quiz || [],
      };
      await run(
        `INSERT INTO ai_cache (content_hash, model_id, prompt_version, processing_version, difficulty, question_count, owner_id, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(content_hash, model_id, prompt_version, processing_version, difficulty, question_count, owner_id)
         DO UPDATE SET payload_json = excluded.payload_json, created_at = CURRENT_TIMESTAMP`,
        [hash, cfg.modelId, cfg.promptVersion, cfg.processingVersion, difficulty, questionCount, ownerId, JSON.stringify(cachePayload)]
      );
    }

    if (aiResult.metrics) {
      console.log(`[Pipeline] doc=${docId} completed:`, JSON.stringify(aiResult.metrics));
    }
  } catch (aiErr) {
    await run(
      `UPDATE documents SET status = 'failed', progress_message = '', error_message = ? WHERE id = ?`,
      [aiErr.message || 'AI processing failed', docId]
    );
  }
}

// Document processing status polling endpoint (distinguishes OCR vs AI stages)
app.get('/api/documents/:id/status', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid document ID' });
    const doc = await get('SELECT id, status, progress_message, error_message, owner_id FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    const msg = doc.progress_message || '';
    const stage = msg.startsWith('OCR Extraction') ? 'ocr' : msg.startsWith('AI Analysis') ? 'ai' : '';
    const pageMatch = msg.match(/Page\s+(\d+)\s+of\s+(\d+)/i);

    res.json({
      id: doc.id,
      status: doc.status,
      progress_message: msg,
      error_message: doc.error_message,
      stage,
      ocrCurrent: pageMatch ? Number(pageMatch[1]) : null,
      ocrTotal: pageMatch ? Number(pageMatch[2]) : null,
    });
  } catch (err) {
    next(err);
  }
});

// Cancel in-progress extraction/AI job while preserving any already extracted pages
app.post('/api/documents/:id/cancel', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid document ID' });
    const doc = await get('SELECT id, status, owner_id FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    const job = activeJobs.get(id);
    if (job) {
      job.cancelled = true;
      if (job.childProcess && !job.childProcess.killed) {
        job.childProcess.kill();
      }
    }

    await run(
      `UPDATE documents SET status = 'failed', progress_message = '', error_message = 'Processing cancelled by user (any extracted pages were preserved).' WHERE id = ? AND status = 'processing'`,
      [id]
    );
    res.json({ success: true, documentId: id });
  } catch (err) {
    next(err);
  }
});

async function runExtractionAndPipeline(docId, storedPath, ext, fileBuffer, subjectInput, { difficulty, questionCount, ownerId }) {
  const jobState = { childProcess: null, cancelled: false };
  activeJobs.set(docId, jobState);

  try {
    await run(`UPDATE documents SET progress_message = 'OCR Extraction · Starting text extraction...' WHERE id = ?`, [docId]);

    const extractedText = await new Promise((resolve, reject) => {
      const child = spawn('python', [path.join(__dirname, 'extractor.py'), storedPath, '--stream']);
      jobState.childProcess = child;

      let outBuf = '';
      let errLineBuf = '';
      let lastSavedLen = 0;

      child.stdout.on('data', async (chunk) => {
        outBuf += chunk.toString('utf8');
        if (outBuf.length > lastSavedLen) {
          lastSavedLen = outBuf.length;
          run(`UPDATE documents SET text_content = ?, page_count = ? WHERE id = ?`, [outBuf, countPages(outBuf), docId]).catch(() => {});
        }
      });

      child.stderr.on('data', (chunk) => {
        errLineBuf += chunk.toString('utf8');
        const lines = errLineBuf.split(/\r?\n/);
        errLineBuf = lines.pop() || '';
        for (const line of lines) {
          if (line.startsWith('OCR_PROGRESS:')) {
            try {
              const p = JSON.parse(line.slice('OCR_PROGRESS:'.length));
              run(
                `UPDATE documents SET progress_message = ? WHERE id = ? AND status = 'processing'`,
                [`OCR Extraction · Page ${p.current} of ${p.total}`, docId]
              ).catch(() => {});
            } catch {
              // Ignore malformed progress line
            }
          }
        }
      });

      child.on('error', (err) => reject(err));
      child.on('close', async (code) => {
        if (outBuf.trim()) {
          await run(`UPDATE documents SET text_content = ?, page_count = ? WHERE id = ?`, [outBuf, countPages(outBuf), docId]).catch(() => {});
        }
        if (jobState.cancelled) {
          return reject(new Error('Processing cancelled by user (partial extracted text preserved).'));
        }
        if (code !== 0 && !outBuf.trim()) {
          if (ext === '.txt' || ext === '.md') {
            return resolve(fileBuffer.toString('utf-8'));
          }
          return reject(new Error('Failed to extract text from the document. Ensure it is not corrupted.'));
        }
        resolve(outBuf);
      });
    });

    if (jobState.cancelled) return;

    if (!extractedText || !extractedText.trim()) {
      await run(
        `UPDATE documents SET status = 'failed', progress_message = '', error_message = 'No readable text found in document.' WHERE id = ?`,
        [docId]
      );
      return;
    }

    const pageCount = countPages(extractedText);
    const cfg = getPipelineConfig();
    const contentHash = computeContentHash(cleanAcademicText(extractedText));

    await run(
      `UPDATE documents SET text_content = ?, page_count = ?, content_hash = ? WHERE id = ?`,
      [extractedText, pageCount, contentHash, docId]
    );

    const cached = await get(
      `SELECT payload_json FROM ai_cache
       WHERE content_hash = ? AND model_id = ? AND prompt_version = ? AND processing_version = ?
         AND difficulty = ? AND question_count = ? AND owner_id = ?`,
      [contentHash, cfg.modelId, cfg.promptVersion, cfg.processingVersion, difficulty, questionCount, ownerId]
    );

    if (cached) {
      const parsedCache = safeJsonParse(cached.payload_json, null);
      if (parsedCache && parsedCache.summary) {
        const finalSubject = subjectInput || parsedCache.subject || 'General';
        await run(
          `UPDATE documents
           SET subject = ?, summary = ?, quick_summary = ?, topic_explanations = ?, summary_sections = ?,
               key_points = ?, key_concepts = ?, flashcards = ?, status = 'completed', progress_message = '',
               error_message = NULL, model_id = ?, prompt_version = ?, processing_version = ?
           WHERE id = ?`,
          [
            finalSubject,
            parsedCache.summary,
            JSON.stringify(parsedCache.quickSummary || {}),
            JSON.stringify(parsedCache.topicExplanations || []),
            JSON.stringify(parsedCache.summarySections || []),
            JSON.stringify(parsedCache.keyPoints || []),
            JSON.stringify(parsedCache.keyConcepts || []),
            JSON.stringify(parsedCache.flashcards || []),
            cfg.modelId,
            cfg.promptVersion,
            cfg.processingVersion,
            docId,
          ]
        );
        await saveGeneratedArtifacts(docId, finalSubject, parsedCache);
        return;
      }
    }

    await runDocumentPipeline(docId, extractedText, subjectInput, { difficulty, questionCount, ownerId, contentHash });
  } catch (err) {
    // Save whatever partial text was extracted before failure/cancellation
    await run(
      `UPDATE documents SET status = 'failed', progress_message = '', error_message = ? WHERE id = ?`,
      [err.message || 'Document extraction failed', docId]
    );
  } finally {
    activeJobs.delete(docId);
  }
}

// Upload & Process document or raw text (202 async for files with live OCR progress)
app.post('/api/upload', aiRateLimiter, (req, res, next) => {
  upload.single('file')(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({ error: uploadErr.message || 'File upload failed.' });
    }

    try {
      const subjectInput = (req.body.subject || '').trim();
      const tagsInput = safeJsonParse(req.body.tags, []);
      const difficulty = req.body.difficulty || 'medium';
      const questionCount = Number(req.body.questionCount) || 5;
      const ownerId = getOwnerId(req);

      if (req.body.rawText) {
        const extractedText = String(req.body.rawText);
        if (!extractedText.trim()) return res.status(400).json({ error: 'No text provided.' });
        const originalname = sanitizeFilename(req.body.fileName || 'Pasted_Notes.txt');
        const fileSize = Buffer.byteLength(extractedText, 'utf8');
        const pageCount = countPages(extractedText);
        const cfg = getPipelineConfig();
        const contentHash = computeContentHash(cleanAcademicText(extractedText));

        const cached =
          req.body.bypassCache === 'true'
            ? null
            : await get(
                `SELECT payload_json FROM ai_cache
                 WHERE content_hash = ? AND model_id = ? AND prompt_version = ? AND processing_version = ?
                   AND difficulty = ? AND question_count = ? AND owner_id = ?`,
                [contentHash, cfg.modelId, cfg.promptVersion, cfg.processingVersion, difficulty, questionCount, ownerId]
              );

        if (cached) {
          const parsedCache = safeJsonParse(cached.payload_json, null);
          if (parsedCache && parsedCache.summary) {
            const finalSubject = subjectInput || parsedCache.subject || 'General';
            const insertRes = await run(
              `INSERT INTO documents
               (filename, text_content, subject, tags, status, progress_message, file_type, mime_type, file_size, page_count,
                summary, quick_summary, topic_explanations, summary_sections, key_points, key_concepts, flashcards,
                content_hash, model_id, prompt_version, processing_version, owner_id, created_at, last_opened_at)
               VALUES (?, ?, ?, ?, 'completed', '', 'txt', 'text/plain', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
              [
                originalname,
                extractedText,
                finalSubject,
                JSON.stringify(tagsInput),
                fileSize,
                pageCount,
                parsedCache.summary,
                JSON.stringify(parsedCache.quickSummary || {}),
                JSON.stringify(parsedCache.topicExplanations || []),
                JSON.stringify(parsedCache.summarySections || []),
                JSON.stringify(parsedCache.keyPoints || []),
                JSON.stringify(parsedCache.keyConcepts || []),
                JSON.stringify(parsedCache.flashcards || []),
                contentHash,
                cfg.modelId,
                cfg.promptVersion,
                cfg.processingVersion,
                ownerId,
              ]
            );
            const docId = insertRes.lastID;
            await saveGeneratedArtifacts(docId, finalSubject, parsedCache);
            return res.status(200).json({ id: docId, documentId: docId, filename: originalname, status: 'completed', cacheHit: true });
          }
        }

        const insertRes = await run(
          `INSERT INTO documents (filename, text_content, subject, tags, status, progress_message, file_type, mime_type, file_size, page_count, content_hash, owner_id, created_at, last_opened_at)
           VALUES (?, ?, ?, ?, 'processing', 'AI Analysis · Preparing...', 'txt', 'text/plain', ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          [originalname, extractedText, subjectInput || 'General', JSON.stringify(tagsInput), fileSize, pageCount, contentHash, ownerId]
        );
        const docId = insertRes.lastID;
        setImmediate(() => runDocumentPipeline(docId, extractedText, subjectInput, { difficulty, questionCount, ownerId, contentHash }));
        return res.status(202).json({ id: docId, documentId: docId, filename: originalname, status: 'processing', progress_message: 'AI Analysis · Preparing...', cacheHit: false });
      }

      if (!req.file) {
        return res.status(400).json({ error: 'No file or text provided.' });
      }

      const originalname = sanitizeFilename(req.file.originalname);
      const ext = path.extname(originalname).toLowerCase();
      if (!validateFileMagicBytes(ext, req.file.buffer)) {
        return res.status(400).json({ error: `File contents do not match the declared ${ext} format.` });
      }
      const fileType = ext.replace('.', '') || 'txt';
      const mimeType = req.file.mimetype || 'application/octet-stream';
      const fileSize = req.file.size;

      const storedFilename = `doc_${Date.now()}_${crypto.randomUUID()}${ext}`;
      const storedPath = path.join(STORAGE_DIR, storedFilename);
      fs.writeFileSync(storedPath, req.file.buffer);

      const insertRes = await run(
        `INSERT INTO documents (filename, text_content, subject, tags, status, progress_message, file_type, mime_type, stored_filename, file_size, page_count, owner_id, created_at, last_opened_at)
         VALUES (?, '', ?, ?, 'processing', 'OCR Extraction · Preparing document...', ?, ?, ?, ?, 1, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [originalname, subjectInput || 'General', JSON.stringify(tagsInput), fileType, mimeType, storedFilename, fileSize, ownerId]
      );
      const docId = insertRes.lastID;

      setImmediate(() => {
        runExtractionAndPipeline(docId, storedPath, ext, req.file.buffer, subjectInput, { difficulty, questionCount, ownerId });
      });

      res.status(202).json({
        id: docId,
        documentId: docId,
        filename: originalname,
        status: 'processing',
        progress_message: 'OCR Extraction · Preparing document...',
        cacheHit: false,
      });
    } catch (err) {
      next(err);
    }
  });
});

// Retry failed (or re-process existing) document without re-uploading
app.post('/api/documents/:id/retry', aiRateLimiter, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const doc = await get('SELECT * FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!doc.text_content || !doc.text_content.trim()) {
      return res.status(400).json({ error: 'No stored text available to retry processing.' });
    }

    const ownerId = req.user?.id ? String(req.user.id) : doc.owner_id || 'local';
    await run(`UPDATE documents SET status = 'processing', progress_message = 'Queued for analysis...', error_message = NULL WHERE id = ?`, [id]);

    const difficulty = req.body?.difficulty || 'medium';
    const questionCount = Number(req.body?.questionCount) || 5;

    setImmediate(() => {
      runDocumentPipeline(id, doc.text_content, doc.subject, { difficulty, questionCount, ownerId });
    });

    res.status(202).json({ success: true, documentId: id, status: 'processing' });
  } catch (err) {
    next(err);
  }
});

// Generate fresh quiz with configurable difficulty & question count
app.post('/api/documents/:id/generate-quiz', aiRateLimiter, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { difficulty = 'medium', questionCount = 5 } = req.body || {};
    const doc = await get('SELECT * FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!doc.text_content) return res.status(400).json({ error: 'Document has no text content.' });

    const quiz = await generateQuizWithAI(doc.text_content, { difficulty, questionCount });
    await run('DELETE FROM questions WHERE document_id = ?', [id]);
    for (const q of quiz) {
      await run(
        `INSERT INTO questions (document_id, question, options, correctIndex, difficulty, explanation, topic, source_ref)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          String(q.question),
          JSON.stringify(q.options || []),
          Number(q.correctIndex) || 0,
          String(q.difficulty || difficulty),
          String(q.explanation || ''),
          String(q.topic || doc.subject || 'General'),
          String(q.sourceRef || ''),
        ]
      );
    }

    const saved = await all('SELECT * FROM questions WHERE document_id = ? ORDER BY id ASC', [id]);
    res.json({
      quiz: saved.map((q) => ({
        id: q.id,
        question: q.question,
        options: safeJsonParse(q.options, []),
        correctIndex: q.correctIndex,
        difficulty: q.difficulty,
        explanation: q.explanation,
        topic: q.topic,
        sourceRef: q.source_ref,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Update document metadata or personal notes
app.patch('/api/documents/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const doc = await get('SELECT * FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    const updates = [];
    const params = [];

    if (typeof req.body.filename === 'string' && req.body.filename.trim()) {
      updates.push('filename = ?');
      params.push(sanitizeFilename(req.body.filename.trim()));
    }
    if (typeof req.body.subject === 'string') {
      const subj = req.body.subject.trim() || 'General';
      updates.push('subject = ?');
      params.push(subj);
      await run('UPDATE flashcards SET subject = ? WHERE document_id = ?', [subj, id]);
    }
    if (Array.isArray(req.body.tags)) {
      updates.push('tags = ?');
      params.push(JSON.stringify(req.body.tags.map((t) => String(t).trim()).filter(Boolean)));
    }
    if (typeof req.body.personalNotes === 'string') {
      updates.push('personal_notes = ?');
      params.push(req.body.personalNotes);
    }

    if (updates.length > 0) {
      params.push(id);
      await run(`UPDATE documents SET ${updates.join(', ')} WHERE id = ?`, params);
    }

    const updated = await get('SELECT id, filename, subject, tags, personal_notes FROM documents WHERE id = ?', [id]);
    res.json({ ...updated, tags: safeJsonParse(updated.tags, []) });
  } catch (err) {
    next(err);
  }
});

// Delete document (with ownership check & stored original cleanup)
app.delete('/api/documents/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const doc = await get('SELECT id, stored_filename, owner_id FROM documents WHERE id = ?', [id]);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (!assertOwnership(doc, req)) return res.status(403).json({ error: 'Access denied' });

    if (doc.stored_filename) {
      const safePath = path.join(STORAGE_DIR, path.basename(doc.stored_filename));
      if (fs.existsSync(safePath)) fs.unlinkSync(safePath);
    }

    await run('DELETE FROM chat_conversations WHERE document_id = ?', [id]);
    await run('DELETE FROM document_notes WHERE document_id = ?', [id]);
    await run('DELETE FROM flashcards WHERE document_id = ?', [id]);
    await run('DELETE FROM questions WHERE document_id = ?', [id]);
    await run('DELETE FROM attempts WHERE document_id = ?', [id]);
    await run('DELETE FROM bookmarks WHERE document_id = ?', [id]);
    await run('DELETE FROM documents WHERE id = ?', [id]);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// Flashcards endpoints
app.get('/api/flashcards', async (req, res, next) => {
  try {
    const { documentId, subject, dueOnly } = req.query;
    const where = [];
    const params = [];

    if (documentId) {
      where.push('f.document_id = ?');
      params.push(Number(documentId));
    }
    if (subject && subject !== 'All') {
      where.push('f.subject = ?');
      params.push(subject);
    }
    if (dueOnly === 'true') {
      where.push("f.due_date <= date('now')");
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const cards = await all(
      `SELECT f.*, d.filename as document_name
       FROM flashcards f
       LEFT JOIN documents d ON f.document_id = d.id
       ${whereSql}
       ORDER BY f.due_date ASC, f.id ASC`,
      params
    );
    res.json(cards);
  } catch (err) {
    next(err);
  }
});

app.post('/api/flashcards', async (req, res, next) => {
  try {
    const { documentId = null, subject = 'General', term, definition, sourceRef = '' } = req.body || {};
    if (!term || !definition) return res.status(400).json({ error: 'Term and definition are required.' });

    const r = await run(
      `INSERT INTO flashcards (document_id, subject, term, definition, source_ref) VALUES (?, ?, ?, ?, ?)`,
      [documentId, subject, term.trim(), definition.trim(), sourceRef]
    );
    const card = await get('SELECT * FROM flashcards WHERE id = ?', [r.lastID]);
    res.status(201).json(card);
  } catch (err) {
    next(err);
  }
});

app.post('/api/flashcards/:id/review', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const rating = Number(req.body?.rating); // 0..3
    if (![0, 1, 2, 3].includes(rating)) {
      return res.status(400).json({ error: 'Rating must be 0 (Again), 1 (Hard), 2 (Good), or 3 (Easy).' });
    }

    const card = await get('SELECT * FROM flashcards WHERE id = ?', [id]);
    if (!card) return res.status(404).json({ error: 'Flashcard not found' });

    const nextState = computeSM2(card, rating);
    await run(
      `UPDATE flashcards
       SET ease_factor = ?, interval_days = ?, repetitions = ?, due_date = ?, mastery_level = ?, last_reviewed_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [nextState.ease_factor, nextState.interval_days, nextState.repetitions, nextState.due_date, nextState.mastery_level, id]
    );

    await run(
      `INSERT INTO flashcard_reviews (flashcard_id, document_id, rating) VALUES (?, ?, ?)`,
      [id, card.document_id, rating]
    );

    const updated = await get('SELECT * FROM flashcards WHERE id = ?', [id]);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Quiz attempt submission & history
app.post('/api/submit', async (req, res, next) => {
  try {
    const { documentId, score, totalQuestions, answers = [], mode = 'untimed', difficulty = 'mixed', durationSeconds = 0 } = req.body || {};
    if (!documentId) return res.status(400).json({ error: 'Missing documentId' });

    const r = await run(
      `INSERT INTO attempts (document_id, score, total_questions, answers_json, mode, difficulty, duration_seconds)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [documentId, Number(score) || 0, Number(totalQuestions) || 0, JSON.stringify(answers), mode, difficulty, Number(durationSeconds) || 0]
    );
    res.json({ success: true, attemptId: r.lastID });
  } catch (err) {
    next(err);
  }
});

app.get('/api/attempts', async (req, res, next) => {
  try {
    const rows = await all(`
      SELECT a.*, d.filename, d.subject
      FROM attempts a
      JOIN documents d ON a.document_id = d.id
      ORDER BY a.created_at DESC
    `);
    res.json(rows.map((r) => ({ ...r, answers: safeJsonParse(r.answers_json, []) })));
  } catch (err) {
    next(err);
  }
});

// Bookmarks
app.get('/api/bookmarks', async (req, res, next) => {
  try {
    const rows = await all(`
      SELECT b.*, d.filename as document_name
      FROM bookmarks b
      LEFT JOIN documents d ON b.document_id = d.id
      ORDER BY b.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

app.post('/api/bookmarks', async (req, res, next) => {
  try {
    const { documentId = null, itemType = 'concept', title, content, sourceRef = '' } = req.body || {};
    if (!title || !content) return res.status(400).json({ error: 'Title and content are required.' });
    const r = await run(
      `INSERT INTO bookmarks (document_id, item_type, title, content, source_ref) VALUES (?, ?, ?, ?, ?)`,
      [documentId, itemType, title, content, sourceRef]
    );
    const created = await get('SELECT * FROM bookmarks WHERE id = ?', [r.lastID]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

app.delete('/api/bookmarks/:id', async (req, res, next) => {
  try {
    await run('DELETE FROM bookmarks WHERE id = ?', [Number(req.params.id)]);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// Study Planner: Subjects & Tasks
app.get('/api/subjects', async (req, res, next) => {
  try {
    const rows = await all('SELECT * FROM subjects ORDER BY name COLLATE NOCASE ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

app.post('/api/subjects', async (req, res, next) => {
  try {
    const { name, color = '#1F4E43', examDate = null } = req.body || {};
    if (!name || !name.trim()) return res.status(400).json({ error: 'Subject name is required.' });
    const r = await run(
      `INSERT INTO subjects (name, color, exam_date) VALUES (?, ?, ?)
       ON CONFLICT(name) DO UPDATE SET color = excluded.color, exam_date = COALESCE(excluded.exam_date, subjects.exam_date)`,
      [name.trim(), color, examDate || null]
    );
    const subj = await get('SELECT * FROM subjects WHERE name = ?', [name.trim()]);
    res.status(201).json(subj || { id: r.lastID, name: name.trim(), color, exam_date: examDate });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/subjects/:id', async (req, res, next) => {
  try {
    await run('DELETE FROM subjects WHERE id = ?', [Number(req.params.id)]);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/tasks', async (req, res, next) => {
  try {
    const rows = await all(`
      SELECT t.*, s.name as subject_name, s.color as subject_color
      FROM study_tasks t
      LEFT JOIN subjects s ON t.subject_id = s.id
      ORDER BY CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END,
               CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END,
               t.due_date ASC,
               t.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

app.post('/api/tasks', async (req, res, next) => {
  try {
    const { subjectId = null, title, taskType = 'study', dueDate = null, priority = 'medium', estimatedMinutes = 30 } = req.body || {};
    if (!title || !title.trim()) return res.status(400).json({ error: 'Task title is required.' });
    const r = await run(
      `INSERT INTO study_tasks (subject_id, title, task_type, due_date, priority, estimated_minutes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [subjectId || null, title.trim(), taskType, dueDate || null, priority, Number(estimatedMinutes) || 30]
    );
    const task = await get(
      `SELECT t.*, s.name as subject_name, s.color as subject_color
       FROM study_tasks t LEFT JOIN subjects s ON t.subject_id = s.id WHERE t.id = ?`,
      [r.lastID]
    );
    res.status(201).json(task);
  } catch (err) {
    next(err);
  }
});

app.patch('/api/tasks/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const existing = await get('SELECT * FROM study_tasks WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'Task not found' });

    const status = req.body.status || existing.status;
    const completedAt = status === 'completed' ? new Date().toISOString() : null;

    await run(
      `UPDATE study_tasks
       SET title = ?, task_type = ?, due_date = ?, priority = ?, status = ?, estimated_minutes = ?, completed_at = ?
       WHERE id = ?`,
      [
        req.body.title ?? existing.title,
        req.body.taskType ?? existing.task_type,
        req.body.dueDate !== undefined ? req.body.dueDate : existing.due_date,
        req.body.priority ?? existing.priority,
        status,
        req.body.estimatedMinutes ?? existing.estimated_minutes,
        completedAt,
        id,
      ]
    );
    const updated = await get(
      `SELECT t.*, s.name as subject_name, s.color as subject_color
       FROM study_tasks t LEFT JOIN subjects s ON t.subject_id = s.id WHERE t.id = ?`,
      [id]
    );
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

app.delete('/api/tasks/:id', async (req, res, next) => {
  try {
    await run('DELETE FROM study_tasks WHERE id = ?', [Number(req.params.id)]);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// Focus sessions
app.get('/api/focus-sessions', async (req, res, next) => {
  try {
    const sessions = await all(`
      SELECT * FROM focus_sessions ORDER BY completed_at DESC LIMIT 50
    `);
    const todayRow = await get(`
      SELECT COALESCE(SUM(duration_minutes), 0) as minutes
      FROM focus_sessions WHERE session_type = 'focus' AND date(completed_at) = date('now')
    `);
    res.json({ sessions, todayMinutes: todayRow?.minutes || 0 });
  } catch (err) {
    next(err);
  }
});

app.post('/api/focus-sessions', async (req, res, next) => {
  try {
    const { subjectId = null, subjectName = 'General', durationMinutes, sessionType = 'focus' } = req.body || {};
    const mins = Number(durationMinutes);
    if (!mins || mins <= 0) return res.status(400).json({ error: 'Valid durationMinutes required.' });

    const r = await run(
      `INSERT INTO focus_sessions (subject_id, subject_name, duration_minutes, session_type) VALUES (?, ?, ?, ?)`,
      [subjectId || null, subjectName || 'General', mins, sessionType]
    );
    const created = await get('SELECT * FROM focus_sessions WHERE id = ?', [r.lastID]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// Comprehensive Real-Data Analytics
app.get('/api/analytics', async (req, res, next) => {
  try {
    const attempts = await all(`
      SELECT a.*, d.filename, d.subject
      FROM attempts a
      JOIN documents d ON a.document_id = d.id
      ORDER BY a.created_at ASC
    `);

    const studyTimeTrends = await all(`
      SELECT date(completed_at) as date, SUM(duration_minutes) as minutes
      FROM focus_sessions
      WHERE session_type = 'focus' AND date(completed_at) >= date('now', '-13 days')
      GROUP BY date(completed_at)
      ORDER BY date ASC
    `);

    const subjectPerformance = await all(`
      SELECT COALESCE(NULLIF(d.subject, ''), 'General') as subject,
             COUNT(a.id) as attempt_count,
             ROUND(AVG(CAST(a.score AS FLOAT) / NULLIF(a.total_questions, 0) * 100), 1) as avg_score
      FROM attempts a
      JOIN documents d ON a.document_id = d.id
      GROUP BY COALESCE(NULLIF(d.subject, ''), 'General')
      ORDER BY avg_score DESC
    `);

    const masteryBreakdown = await all(`
      SELECT mastery_level, COUNT(*) as count
      FROM flashcards
      GROUP BY mastery_level
    `);

    const taskStats = await get(`
      SELECT COUNT(*) as total,
             SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed
      FROM study_tasks
    `);

    // Compute weak topics from stored attempt answers_json
    const topicMap = {};
    for (const att of attempts) {
      const answers = safeJsonParse(att.answers_json, []);
      for (const ans of answers) {
        if (!ans || !ans.topic) continue;
        if (!topicMap[ans.topic]) topicMap[ans.topic] = { topic: ans.topic, correct: 0, total: 0 };
        topicMap[ans.topic].total += 1;
        if (ans.isCorrect) topicMap[ans.topic].correct += 1;
      }
    }
    const weakTopics = Object.values(topicMap)
      .map((t) => ({ ...t, accuracy: Math.round((t.correct / t.total) * 100) }))
      .filter((t) => t.accuracy < 75)
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, 6);

    res.json({
      attempts: attempts.slice().reverse(),
      quizProgression: attempts.map((a) => ({
        date: a.created_at,
        filename: a.filename,
        subject: a.subject || 'General',
        scorePct: Math.round((a.score / (a.total_questions || 1)) * 100),
      })),
      studyTimeTrends,
      subjectPerformance,
      masteryBreakdown,
      revisionCompletion: {
        totalTasks: taskStats?.total || 0,
        completedTasks: taskStats?.completed || 0,
      },
      weakTopics,
    });
  } catch (err) {
    next(err);
  }
});

// Central error handler (never leaks internal stack/SQL details)
app.use((err, req, res, next) => {
  console.error('Unhandled API error:', err);
  if (err.message === 'Origin not allowed by CORS') {
    return res.status(403).json({ error: 'CORS policy denied this origin.' });
  }
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3000;

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`AssistIQ backend running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
