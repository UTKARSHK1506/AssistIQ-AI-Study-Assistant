const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'study_assistant.db');
const db = new sqlite3.Database(DB_PATH);

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

async function addColumnIfMissing(table, column, definition) {
  const cols = await all(`PRAGMA table_info(${table})`);
  const exists = cols.some((c) => c.name.toLowerCase() === column.toLowerCase());
  if (!exists) {
    await run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

async function initDatabase() {
  await run('PRAGMA foreign_keys = ON');

  // Base tables (compatible with existing schema)
  await run(`
    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT,
      text_content TEXT,
      summary TEXT,
      key_points TEXT,
      flashcards TEXT
    )
  `);

  // Safe migrations for documents
  await addColumnIfMissing('documents', 'subject', "TEXT DEFAULT 'General'");
  await addColumnIfMissing('documents', 'tags', "TEXT DEFAULT '[]'");
  await addColumnIfMissing('documents', 'status', "TEXT DEFAULT 'completed'");
  await addColumnIfMissing('documents', 'progress_message', "TEXT DEFAULT ''");
  await addColumnIfMissing('documents', 'error_message', 'TEXT');
  await addColumnIfMissing('documents', 'file_type', "TEXT DEFAULT 'txt'");
  await addColumnIfMissing('documents', 'file_size', 'INTEGER DEFAULT 0');
  await addColumnIfMissing('documents', 'page_count', 'INTEGER DEFAULT 1');
  await addColumnIfMissing('documents', 'key_concepts', "TEXT DEFAULT '[]'");
  await addColumnIfMissing('documents', 'summary_sections', "TEXT DEFAULT '[]'");
  await addColumnIfMissing('documents', 'personal_notes', "TEXT DEFAULT ''");
  await addColumnIfMissing('documents', 'created_at', 'DATETIME');
  await addColumnIfMissing('documents', 'last_opened_at', 'DATETIME');
  await addColumnIfMissing('documents', 'content_hash', 'TEXT');
  await addColumnIfMissing('documents', 'model_id', 'TEXT');
  await addColumnIfMissing('documents', 'prompt_version', 'TEXT');
  await addColumnIfMissing('documents', 'processing_version', 'TEXT');
  await addColumnIfMissing('documents', 'owner_id', "TEXT DEFAULT 'local'");
  await addColumnIfMissing('documents', 'stored_filename', 'TEXT');
  await addColumnIfMissing('documents', 'mime_type', 'TEXT');
  await addColumnIfMissing('documents', 'quick_summary', "TEXT DEFAULT ''");
  await addColumnIfMissing('documents', 'topic_explanations', "TEXT DEFAULT '[]'");

  await run(`
    CREATE TABLE IF NOT EXISTS document_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL,
      topic_title TEXT DEFAULT 'General',
      content TEXT NOT NULL DEFAULT '',
      owner_id TEXT DEFAULT 'local',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(document_id) REFERENCES documents(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS chat_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL,
      title TEXT DEFAULT 'New Chat',
      owner_id TEXT DEFAULT 'local',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(document_id) REFERENCES documents(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      source_refs TEXT DEFAULT '[]',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE
    )
  `);

  // Preserve all existing personal_notes by backfilling into document_notes
  const docsWithNotes = await all(`
    SELECT id, personal_notes, owner_id FROM documents
    WHERE personal_notes IS NOT NULL AND TRIM(personal_notes) != ''
      AND NOT EXISTS (SELECT 1 FROM document_notes dn WHERE dn.document_id = documents.id)
  `);
  for (const d of docsWithNotes) {
    await run(
      `INSERT INTO document_notes (document_id, topic_title, content, owner_id) VALUES (?, 'General', ?, ?)`,
      [d.id, d.personal_notes, d.owner_id || 'local']
    );
  }

  await run(`
    CREATE TABLE IF NOT EXISTS ai_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      content_hash TEXT NOT NULL,
      model_id TEXT NOT NULL,
      prompt_version TEXT NOT NULL,
      processing_version TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      question_count INTEGER NOT NULL,
      owner_id TEXT DEFAULT 'local',
      payload_json TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(content_hash, model_id, prompt_version, processing_version, difficulty, question_count, owner_id)
    )
  `);

  // Backfill created_at and file_type for existing rows
  await run(`
    UPDATE documents
    SET created_at = COALESCE(created_at, CURRENT_TIMESTAMP),
        last_opened_at = COALESCE(last_opened_at, CURRENT_TIMESTAMP),
        status = COALESCE(status, 'completed'),
        subject = COALESCE(NULLIF(subject, ''), 'General')
    WHERE created_at IS NULL OR last_opened_at IS NULL OR status IS NULL OR subject IS NULL OR subject = ''
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER,
      question TEXT,
      options TEXT,
      correctIndex INTEGER,
      FOREIGN KEY(document_id) REFERENCES documents(id) ON DELETE CASCADE
    )
  `);
  await addColumnIfMissing('questions', 'difficulty', "TEXT DEFAULT 'medium'");
  await addColumnIfMissing('questions', 'explanation', "TEXT DEFAULT ''");
  await addColumnIfMissing('questions', 'topic', "TEXT DEFAULT 'General'");
  await addColumnIfMissing('questions', 'source_ref', "TEXT DEFAULT ''");

  await run(`
    CREATE TABLE IF NOT EXISTS attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER,
      score INTEGER,
      total_questions INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(document_id) REFERENCES documents(id) ON DELETE CASCADE
    )
  `);
  await addColumnIfMissing('attempts', 'answers_json', "TEXT DEFAULT '[]'");
  await addColumnIfMissing('attempts', 'mode', "TEXT DEFAULT 'untimed'");
  await addColumnIfMissing('attempts', 'difficulty', "TEXT DEFAULT 'mixed'");
  await addColumnIfMissing('attempts', 'duration_seconds', 'INTEGER DEFAULT 0');

  // Normalized flashcards table for SM-2 spaced repetition
  await run(`
    CREATE TABLE IF NOT EXISTS flashcards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER,
      subject TEXT DEFAULT 'General',
      term TEXT NOT NULL,
      definition TEXT NOT NULL,
      source_ref TEXT DEFAULT '',
      ease_factor REAL DEFAULT 2.5,
      interval_days INTEGER DEFAULT 0,
      repetitions INTEGER DEFAULT 0,
      due_date DATE DEFAULT (date('now')),
      mastery_level TEXT DEFAULT 'new',
      last_reviewed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(document_id) REFERENCES documents(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS flashcard_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      flashcard_id INTEGER NOT NULL,
      document_id INTEGER,
      rating INTEGER NOT NULL,
      reviewed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(flashcard_id) REFERENCES flashcards(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER,
      item_type TEXT DEFAULT 'concept',
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      source_ref TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(document_id) REFERENCES documents(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      color TEXT DEFAULT '#1F4E43',
      exam_date DATE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS study_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_id INTEGER,
      title TEXT NOT NULL,
      task_type TEXT DEFAULT 'study',
      due_date DATE,
      priority TEXT DEFAULT 'medium',
      status TEXT DEFAULT 'pending',
      estimated_minutes INTEGER DEFAULT 30,
      completed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(subject_id) REFERENCES subjects(id) ON DELETE SET NULL
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS focus_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_id INTEGER,
      subject_name TEXT DEFAULT 'General',
      duration_minutes INTEGER NOT NULL,
      session_type TEXT DEFAULT 'focus',
      completed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(subject_id) REFERENCES subjects(id) ON DELETE SET NULL
    )
  `);

  // Backfill flashcards table from existing documents.flashcards JSON if not already migrated
  const existingDocs = await all(`
    SELECT d.id, d.subject, d.flashcards
    FROM documents d
    WHERE d.flashcards IS NOT NULL AND d.flashcards != '' AND d.flashcards != '[]'
      AND NOT EXISTS (SELECT 1 FROM flashcards f WHERE f.document_id = d.id)
  `);

  for (const doc of existingDocs) {
    try {
      const cards = JSON.parse(doc.flashcards);
      if (Array.isArray(cards)) {
        for (const card of cards) {
          if (card && card.term && card.definition) {
            await run(
              `INSERT INTO flashcards (document_id, subject, term, definition, source_ref) VALUES (?, ?, ?, ?, ?)`,
              [doc.id, doc.subject || 'General', String(card.term), String(card.definition), String(card.sourceRef || '')]
            );
          }
        }
      }
    } catch {
      // Ignore malformed legacy JSON
    }
  }
}

module.exports = {
  db,
  run,
  get,
  all,
  initDatabase,
};
