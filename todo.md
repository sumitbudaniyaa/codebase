# Codebase Documentation Generator — Todo

## Completed
- [x] Monorepo structure (frontend / backend / ai-service)
- [x] Auth system (JWT, bcrypt, register/login)
- [x] GitHub URL cloning + ZIP upload
- [x] Fire-and-poll async report generation (POST /index → 202, poll /index/{id}/status)
- [x] Full TypeScript migration (backend + frontend)
- [x] Gemini 2.5 Flash integration (google-genai SDK v1)
- [x] Report generation: reads EVERY file, single-call or batched for large repos
- [x] Report stored in MongoDB, served via GET /repos/:id/report
- [x] Frontend: react-markdown report viewer with download button
- [x] Removed chatbot / RAG / embedding / Qdrant pipeline entirely
- [x] Startup recovery job for stuck repos

## Potential Improvements
- [ ] PDF export (via print-to-PDF or a library)
- [ ] Report section navigation (table of contents sidebar)
- [ ] Public share link for reports
- [ ] Streaming report generation (show sections as they complete)
- [ ] Re-use cloned files without re-cloning on regenerate
