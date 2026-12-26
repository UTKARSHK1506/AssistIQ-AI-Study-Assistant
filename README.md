# AssistIQ

AssistIQ is a local web application that turns study documents into summaries, topic explanations, flashcards, quizzes, and a document-aware chat workspace.

## Overview

AssistIQ runs locally with a React frontend, an Express backend, a Python document-extraction script, and an embedded SQLite database. It supports PDF, DOCX, PPTX, TXT, MD, and image files. Extracted document content is processed using the Groq API to generate study materials and answer questions grounded in the source text.

The application stores documents and study data locally. An internet connection and a Groq API key are required for AI-powered features.

![AssistIQ Welcome Screen](outputs/welcome.png)

![AssistIQ Dashboard](outputs/dashboard.png)

## Features

- **Document Library**: Upload PDF, DOCX, PPTX, TXT, MD, PNG, JPG, or WEBP files (up to 25 MB), or paste raw text. Search documents, filter by subject, sort by activity, date, or title, rename, delete, and retry failed jobs.
- **Document Preview**: View uploaded PDFs and images in a modal, or browse extracted page and slide text with zoom, search, and download controls.
- **Quick Summary**: Generate an overview, main objective, key findings, takeaways, and key terms.
- **Detailed Explanation**: Explore ranked topics with explanations, source page and slide references, examples, and locally rendered Mermaid diagrams.
- **Personal Notes**: Create searchable, topic-linked notes with automatic saving in SQLite.
- **Ask AssistIQ**: Ask questions about uploaded documents with page and slide citations, conversation history, Markdown, table and Mermaid rendering, and a general assistant on other pages.
- **Flashcards**: Review cards, use spaced-repetition scheduling, track mastery, organise subject decks, shuffle cards, review due cards, create custom cards, and export to CSV or Anki TSV.
- **Quiz Engine**: Generate quizzes with configurable difficulty and question count (5–15), timed or untimed attempts, answer explanations, topic breakdowns, retry-incorrect mode, and session recovery.
- **Study Planner and Focus Mode**: Organise subjects, exam dates and prioritised tasks. Use a weekly calendar and Pomodoro timer with session logs.
- **Analytics and Bookmarks**: Track quiz performance, focus time, subject averages, flashcard mastery and weak topics. Save important concepts as bookmarks.

## Technology Stack

- **Frontend**: React 19, Vite 8, Tailwind CSS v4, React Router v7, Lucide React, Recharts, Mermaid, `date-fns`
- **Backend**: Node.js, Express 5, Multer, `express-rate-limit`, SQLite3, Groq SDK
- **Extraction**: Python 3, `PyMuPDF` (`fitz`), `pdfplumber`, `python-docx`, `python-pptx`, `rapidocr-onnxruntime`, Pillow

## Project Structure

```text
.
├── backend/
│   ├── ai.js
│   ├── db.js
│   ├── extractor.py
│   ├── server.js
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── lib/
│   │   └── pages/
│   └── .env.example
└── outputs/
    ├── welcome.png
    ├── dashboard.png
    └── quiz-engine.png
```

## Prerequisites

- Node.js 20.19+ or 22.12+
- Python 3.9+
- A Groq API key from [Groq Console](https://console.groq.com/keys)

## Installation and Setup

Clone the repository:

```bash
git clone https://github.com/UTKARSHK1506/AssistIQ-AI-Study-Assistant.git
cd AssistIQ-AI-Study-Assistant
```

### 1. Backend Dependencies

```bash
cd backend
npm install
pip install -r requirements.txt
```

### 2. Frontend Dependencies

Open a second terminal from the project root:

```bash
cd frontend
npm install
```

## Environment Variables

Copy `backend/.env.example` to `backend/.env` and configure:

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

Keep API keys in the backend environment file. Never expose them through frontend environment variables or commit them to Git.

## Running the Application

Start the backend from the project root:

```bash
cd backend
node server.js
```

The backend initialises the SQLite database automatically when it starts for the first time.

Start the frontend in a second terminal:

```bash
cd frontend
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.
