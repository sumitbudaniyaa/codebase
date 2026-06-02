# Architecture

## System Overview

```
User (Browser)
    │
    ▼
Frontend — React 18 + Vite + Tailwind (port 5173)
    │  REST API calls
    ▼
Backend — Node.js + Express + MongoDB (port 3001)
    │  HTTP to AI Service
    ▼
AI Service — Python + FastAPI (port 8000)
    │  Gemini API
    ▼
Gemini 2.5 Flash (Google AI)
```

## Report Generation Flow

```
1. User submits GitHub URL
2. Backend: cloneRepo() → shallow git clone to uploads/repos/{id}
3. Backend: triggerReport() runs in background
   a. POST /index → AI service (202 Accepted)
   b. Poll GET /index/{id}/status every 15s (up to 60 min)
4. AI Service (background task):
   a. parse_directory() — reads every source file (skips node_modules, .git, etc.)
   b. Estimate total chars
   c. If ≤ 2.8M chars: single Gemini call with all files
   d. If > 2.8M chars: batch by file groups, generate per-batch module docs, merge
   e. Gemini 2.5 Flash produces full Markdown report
   f. Status → "done", report stored in MongoDB
5. Frontend polls repo status, fetches report when ready
6. Report rendered with react-markdown, downloadable as .md
```

## Backend API

| Method | Path | Description |
|--------|------|-------------|
| POST | /api/auth/register | Register user |
| POST | /api/auth/login | Login, returns JWT |
| GET | /api/repos | List repos (auth) |
| POST | /api/repos/github | Add GitHub repo + trigger report |
| POST | /api/repos/upload | Upload ZIP + trigger report |
| GET | /api/repos/:id | Get repo metadata |
| DELETE | /api/repos/:id | Delete repo + files |
| GET | /api/repos/:id/status | Poll report generation status |
| GET | /api/repos/:id/report | Fetch generated Markdown report |
| POST | /api/repos/:id/regenerate | Re-run report generation |

## AI Service API

| Method | Path | Description |
|--------|------|-------------|
| GET | /health | Health check |
| POST | /index | Start report generation (202) |
| GET | /index/{id}/status | Poll status (running/done/failed/not_found) |
| DELETE | /index/{id} | Clear job state |

## File Structure

```
codebase-assistant/
├── frontend/               React + Vite (TypeScript)
│   └── src/
│       ├── pages/          DashboardPage, RepoDetailPage, LoginPage, RegisterPage
│       ├── components/     AddRepoModal, Sidebar, StatusBadge
│       ├── hooks/          useRepos (includes useReport, useRepoStatus)
│       ├── services/       api, authService, repoService
│       ├── store/          authStore, repoStore (Zustand)
│       └── types/          IUser, IRepository, AuthState, RepoState
├── backend/                Node.js + Express (TypeScript)
│   └── src/
│       ├── controllers/    repoController, authController
│       ├── models/         User, Repository
│       ├── routes/         auth, repos
│       ├── services/       aiService (HTTP to AI service), repoService (clone/files)
│       ├── middleware/      auth (JWT), error, upload, validate
│       ├── jobs/           recoverStuckRepos (on startup)
│       └── config/         db, env
└── ai-service/             Python + FastAPI
    ├── main.py             Routes + background task runner
    ├── services/
    │   └── report_service.py   Core report generation logic
    ├── parsers/
    │   └── repo_parser.py      Directory walker + file reader
    └── utils/
        ├── config.py
        └── logger.py
```

## MongoDB Schemas

### User
```
{ name, email, password (bcrypt), repositories: [ObjectId] }
```

### Repository
```
{
  name, description, githubUrl, uploadType (github|zip),
  status (pending|indexing|indexed|failed),
  owner: ObjectId,
  fileCount, errorMessage, localPath,
  report: String (Markdown),
  indexedAt, createdAt, updatedAt
}
```

## Large Repo Batching

Gemini 2.5 Flash supports 1M input tokens (~4M chars). For repos exceeding 2.8M chars:
1. Files split into batches of ≤ 2.8M chars each
2. Each batch → "module documentation" Gemini call
3. Final "merge" call combines all module docs into the full structured report
