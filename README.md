# AssistIQ

AssistIQ is a local web application that turns study documents into summaries, topic explanations, flashcards, quizzes, and a document-aware chat workspace.

## Overview

AssistIQ runs locally with a React frontend, an Express backend, a Python document-extraction script, and an embedded SQLite database. Uploaded PDF, DOCX, PPTX, TXT, MD, and image files are parsed on the backend and sent to the Groq API to generate study materials and answer questions grounded in the extracted text.

![AssistIQ Welcome Screen](outputs/welcome.png)

![AssistIQ Dashboard](outputs/dashboard.png)

## Features

- **Document Library**: Upload PDF, DOCX, PPTX, TXT, MD, PNG, JPG, or WEBP files (up to 25 MB) or paste raw text. Search across titles, summaries, and extracted text; filter by subject; sort by recent activity, date, or title; rename, delete, or retry failed jobs.
- **Document Preview**: View uploaded PDFs and images inline via a modal, or browse extracted page/slide text with zoom, search, and download controls.
- **Quick Summary**: Short overview, main objective, key findings, takeaways, and key terms.
- **Detailed Explanation**: Ranked core topics with step-by-step explanations, source page/slide references, grounded examples, and local Mermaid diagram rendering.
- **Personal Notes**: Topic-linked and searchable notes with debounced autosave in SQLite.
- **Ask AssistIQ**: Document-aware chat with page/slide citations, Markdown/table/Mermaid rendering, conversation history, and a general assistant drawer on non-document pages.
- **Flashcards**: Flip cards, SM-2 spaced-repetition scheduling, mastery tracking, subject decks, shuffle mode, due-today queue, custom cards, and CSV / Anki TSV export.
- **Quiz Engine**: Configurable difficulty (`easy`, `medium`, `hard`) and question count (`5`–`15`), timed or untimed mode, explanations, topic breakdown, retry-incorrect mode, and `localStorage` session recovery.
- **Study Planner & Focus Mode**: Subjects, exam dates, prioritized tasks, weekly calendar, and a Pomodoro timer with session logs.
- **Analytics & Bookmarks**: Charts for quiz progression, focus minutes, subject averages, flashcard mastery, and weak topics, plus saved concept bookmarks.

## Technology Stack

- **Frontend**: React 19, Vite 8, Tailwind CSS v4, React Router v7, Lucide React, Recharts, Mermaid, `date-fns`
- **Backend**: Node.js, Express 5, Multer, `express-rate-limit`, SQLite3, Groq SDK
- **Extraction**: Python 3, `PyMuPDF` (`fitz`), `pdfplumber`, `python-docx`, `python-pptx`, `rapidocr-onnxruntime`, `Pillow`

## Project Structure

```text
.
├── backend/
│   ├── ai.js                # Groq prompts, noise filtering, chunked map-reduce, retrieval, chat
│   ├── db.js                # SQLite schema initialization and migrations
│   ├── extractor.py         # PDF, DOCX, PPTX, image, and OCR text extraction
│   ├── server.js            # Express REST API, file storage, rate limiting, and SSE/polling jobs
│   ├── requirements.txt     # Python extraction dependencies
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/      # Layout, WelcomeScreen, AskAssistIQ, DocumentPreviewModal, MermaidDiagram
│   │   ├── context/         # FocusContext (persistent Pomodoro state)
│   │   ├── lib/             # api.js client and Markdown/PDF/CSV/Anki exporters
│   │   └── pages/           # Dashboard, Library, Workspace, Flashcards, Quiz, Planner, Focus, Analytics, Bookmarks
│   └── .env.example
└── outputs/                 # Application screenshots (welcome, dashboard, quiz-engine)
```

## Prerequisites

- Node.js 18+
- Python 3.9+
- A Groq API key from https://console.groq.com/keys

## Installation and Setup

1. **Backend dependencies**
   ```bash
   cd backend
   npm install
   pip install -r requirements.txt
   ```

2. **Frontend dependencies**
   ```bash
   cd frontend
   npm install
   ```

## Environment Variables

Copy `backend/.env.example` to `backend/.env`:

```env
GROQ_API_KEY=your_groq_api_key_here
PORT=3000
GROQ_MAP_MODEL=openai/gpt-oss-20b
GROQ_SYNTHESIS_MODEL=openai/gpt-oss-120b
GROQ_TPM_LIMIT=8000
GROQ_MAX_RETRIES=3
CORS_ORIGIN=http://localhost:5173,http://127.0.0.1:5173
AI_RATE_LIMIT_MAX=30
```

Copy `frontend/.env.example` to `frontend/.env`:

```env
VITE_API_URL=http://localhost:3000/api
```

## Running the Application

Start the backend server (creates `backend/study_assistant.db` automatically on first run):

```bash
cd backend
node server.js
```

Start the frontend development server in a second terminal:

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` in a browser.

## Limitations

- Single-user local application; no user authentication or multi-tenant isolation is implemented.
- Free-tier Groq keys enforce token-per-minute (8,000 TPM) and daily token/request limits; large multi-hundred-page PDFs use stratified extractive sampling.
- OCR via `RapidOCR` extracts printed and legible handwritten text, but hand-drawn diagrams, state graphs, and complex mathematical notation are not reliably recognized.
- Document chat retrieval uses keyword and page/slide matching rather than vector embeddings.
