import asyncio
import os
from contextlib import asynccontextmanager
from typing import Dict, Optional

from fastapi import FastAPI, BackgroundTasks, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from utils.config import settings
from utils.logger import get_logger
from services.report_service import generate_report, generate_chat_reply

logger = get_logger(__name__)

# In-memory job tracker — resets on service restart (acceptable for local use)
_jobs: Dict[str, Dict] = {}


@asynccontextmanager
async def lifespan(app: FastAPI):
    os.makedirs(settings.REPO_CLONE_DIR, exist_ok=True)
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    logger.info(f"AI Service starting on port {settings.PORT}")
    yield
    logger.info("AI Service shutting down")


app = FastAPI(title="Codebase AI Service", version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class ReportRequest(BaseModel):
    repository_id: str
    local_path: str
    upload_type: str  # "github" | "zip"
    repo_name: Optional[str] = ""
    github_url: Optional[str] = ""


class ChatRequest(BaseModel):
    message: str
    report: str
    repository_id: str
    history: list = []


async def _run_report_background(request: ReportRequest) -> None:
    repo_id = request.repository_id

    def _on_progress(msg: str) -> None:
        if repo_id in _jobs:
            _jobs[repo_id]["message"] = msg

    try:
        result = await generate_report(
            repository_id=repo_id,
            local_path=request.local_path,
            upload_type=request.upload_type,
            repo_name=request.repo_name or "",
            github_url=request.github_url or "",
            on_progress=_on_progress,
        )
        _jobs[repo_id] = {
            "status": "done",
            "file_count": result["file_count"],
            "report": result["report"],
            "token_count": result.get("token_count", 0),
            "generation_time_ms": result.get("generation_time_ms", 0),
            "metrics": result.get("metrics"),
        }
        logger.info(
            f"Report done for {repo_id}: {result['file_count']} files | "
            f"{result.get('token_count', 0):,} tokens | "
            f"{result.get('generation_time_ms', 0) / 1000:.1f}s"
        )

        # Build RAG index asynchronously so it's ready for the first chat message
        asyncio.create_task(_build_rag_index(repo_id, result["report"]))
    except FileNotFoundError as e:
        _jobs[repo_id] = {"status": "failed", "error": str(e)}
        logger.error(f"Path not found for {repo_id}: {e}")
    except Exception as e:
        _jobs[repo_id] = {"status": "failed", "error": str(e)}
        logger.error(f"Report generation failed for {repo_id}: {e}")


@app.get("/health")
async def health():
    return {"status": "ok", "service": "ai-service"}


@app.post("/index", status_code=202)
async def start_report(request: ReportRequest, background_tasks: BackgroundTasks):
    repo_id = request.repository_id
    # Reset any previous state so the backend always gets a fresh run
    _jobs[repo_id] = {"status": "running", "message": "Starting…"}
    background_tasks.add_task(_run_report_background, request)
    logger.info(f"Accepted report job for {repo_id}")
    return {"status": "accepted", "repository_id": repo_id}


@app.get("/index/{repository_id}/status")
async def get_status(repository_id: str):
    job = _jobs.get(repository_id)
    if not job:
        return {"status": "not_found", "repository_id": repository_id}
    return {"repository_id": repository_id, **job}


async def _build_rag_index(repo_id: str, report: str) -> None:
    from services.rag_service import build_index
    try:
        n = await build_index(repo_id, report)
        logger.info(f"[RAG] Index ready: {n} chunks for {repo_id}")
    except Exception as e:
        logger.warning(f"[RAG] Index build failed for {repo_id}: {e}")


@app.delete("/index/{repository_id}")
async def delete_job(repository_id: str):
    from services.rag_service import delete_index
    _jobs.pop(repository_id, None)
    delete_index(repository_id)
    return {"status": "deleted", "repository_id": repository_id}


@app.post("/chat")
async def chat(request: ChatRequest):
    try:
        reply = await generate_chat_reply(
            request.report, request.repository_id, request.history, request.message
        )
        return {"reply": reply}
    except Exception as e:
        err_str = str(e)
        if "429" in err_str or "RESOURCE_EXHAUSTED" in err_str:
            raise HTTPException(status_code=429, detail="Gemini rate limit reached. Please wait a minute and try again.")
        raise HTTPException(status_code=500, detail="Chat generation failed.")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=settings.PORT, reload=True)
