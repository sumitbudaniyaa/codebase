# Codebase Documentation Generator

Generate enterprise-level technical documentation for any GitHub repository or ZIP archive using Gemini AI. Every file is analyzed and documented — no sampling.

## How It Works

1. Paste a GitHub URL (or upload a ZIP)
2. The app clones the repository and reads **every file**
3. Gemini 2.5 Flash analyzes the full codebase (up to 1M tokens in a single pass)
4. A comprehensive Markdown report is generated covering architecture, APIs, data models, setup guide, and more
5. View the report in-browser or download as `.md`

## Quick Start

### Prerequisites
- Node.js 18+
- Python 3.11+
- MongoDB running on `localhost:27017`

**Install MongoDB locally (one-time):**
```bash
brew tap mongodb/brew && brew install mongodb-community
brew services start mongodb-community
```

### Setup

```bash
# Install dependencies
cd backend && npm install
cd ../frontend && npm install
cd ../ai-service && python -m venv venv && source venv/bin/activate && pip install -r requirements.txt
```

### Configure API Key

Edit `ai-service/.env`:
```
GEMINI_API_KEY=your-gemini-api-key
EMBEDDING_MODEL=models/gemini-embedding-001
LLM_MODEL=models/gemini-2.5-flash
```

### Run (3 terminals)

```bash
# Terminal 1 — Backend (port 3001)
cd backend && npm run dev

# Terminal 2 — AI Service (port 8000)
cd ai-service && source venv/bin/activate && uvicorn main:app --reload --port 8000

# Terminal 3 — Frontend (port 5173)
cd frontend && npm run dev
```

Open **http://localhost:5173**

---

## Architecture

```
Frontend (React + Vite)
    │  POST /repos/github (GitHub URL)
    ▼
Backend (Node.js + Express + MongoDB)
    │  POST /index  (fire-and-forget → 202)
    │  GET  /index/{id}/status  (poll every 15s)
    ▼
AI Service (Python + FastAPI)
    │  parse_directory()  — read all source files
    │  generate_report()  — single Gemini call (or batched for large repos)
    ▼
Gemini 2.5 Flash (1M token context)
    → Produces full Markdown documentation
```

## Tech Stack

| Layer | Tech |
|-------|------|
| Frontend | React 18 + Vite + Tailwind + Zustand + react-markdown |
| Backend | Node.js + Express + MongoDB + Mongoose (TypeScript) |
| AI Service | Python 3.11 + FastAPI + google-genai SDK |
| LLM | Gemini 2.5 Flash (1M context window) |

## Generated Report Sections

1. Executive Summary
2. Architecture Overview (with ASCII diagram)
3. Technology Stack (table with versions)
4. Annotated Project Structure
5. Module-by-Module Documentation (every file)
6. API Reference (all endpoints)
7. Data Models & Schemas
8. Environment Variables (table)
9. Dependencies Analysis
10. Security & Authentication
11. Development Setup Guide
12. Deployment Guide
