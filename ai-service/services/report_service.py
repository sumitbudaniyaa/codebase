import asyncio
import json
import os
import re
import time
from typing import Callable, Dict, List, Optional, Tuple

from google import genai
from google.genai import types

from parsers.repo_parser import parse_directory, extract_zip, compute_file_metrics
from utils.config import settings
from utils.logger import get_logger

logger = get_logger(__name__)

# gemini-2.5-flash free tier: 250K input tokens/min (~4 chars/token = 1M chars/min).
# Keep each batch under 150K tokens (600K chars) with 65s gap to reset the quota window.
MAX_BATCH_CHARS = 600_000
CHARS_PER_TOKEN = 4
INTER_BATCH_DELAY = 65  # seconds between calls to reset the per-minute token counter

_client = None


def _get_client() -> genai.Client:
    global _client
    if _client is None:
        _client = genai.Client(api_key=settings.GEMINI_API_KEY)
    return _client


def _file_block(f: Dict) -> str:
    return f"### {f['file_path']}\n```{f['language']}\n{f['content']}\n```\n"


def _split_into_batches(files: List[Dict]) -> List[List[Dict]]:
    batches: List[List[Dict]] = []
    current: List[Dict] = []
    current_chars = 0

    for f in files:
        size = len(f["content"]) + len(f["file_path"]) + 30
        if current and current_chars + size > MAX_BATCH_CHARS:
            batches.append(current)
            current = []
            current_chars = 0
        current.append(f)
        current_chars += size

    if current:
        batches.append(current)

    return batches


def _parse_retry_delay(error_str: str) -> float:
    """Extract suggested retry delay from a 429 error message, default 65s."""
    match = re.search(r'retry[^0-9]*(\d+(?:\.\d+)?)\s*s', error_str, re.IGNORECASE)
    if match:
        return min(float(match.group(1)) + 5, 120)
    return 65.0


async def _call_gemini(
    prompt: str,
    max_retries: int = 6,
    temperature: float = 0.1,
    max_output_tokens: int = 65536,
    contents: Optional[list] = None,
    system_instruction: Optional[str] = None,
) -> Tuple[str, int]:
    """Returns (text, total_token_count). Pass `contents` for multi-turn chat."""
    client = _get_client()
    delay = 65.0

    call_contents = contents or [types.Content(role="user", parts=[types.Part(text=prompt)])]
    config = types.GenerateContentConfig(
        temperature=temperature,
        max_output_tokens=max_output_tokens,
        **({"system_instruction": system_instruction} if system_instruction else {}),
    )

    for attempt in range(max_retries):
        try:
            response = await client.aio.models.generate_content(
                model=settings.LLM_MODEL,
                contents=call_contents,
                config=config,
            )
            token_count = 0
            if response.usage_metadata:
                token_count = response.usage_metadata.total_token_count or 0
            return response.text or "", token_count

        except Exception as e:
            err = str(e)
            is_rate_limit = "429" in err or "RESOURCE_EXHAUSTED" in err
            is_last = attempt == max_retries - 1

            is_retryable = is_rate_limit or "503" in err or "UNAVAILABLE" in err
            if is_retryable and not is_last:
                if is_rate_limit:
                    wait = _parse_retry_delay(err)
                else:
                    wait = min(delay * (2 ** attempt), 120)
                logger.warning(f"Retryable error (attempt {attempt + 1}/{max_retries}), waiting {wait:.0f}s: {err[:80]}")
                await asyncio.sleep(wait)
            else:
                raise


def _build_full_prompt(repo_name: str, github_url: str, files: List[Dict]) -> str:
    file_blocks = "\n".join(_file_block(f) for f in files)
    source_line = f"Source: {github_url}" if github_url else ""
    file_list = "\n".join(f"- {f['file_path']}" for f in files)

    return f"""You are a senior software architect producing enterprise-grade technical documentation for a production codebase.

**Repository:** {repo_name}
{source_line}
**Files being documented:** {len(files)}

---
## ALL SOURCE FILES

{file_blocks}

---

## TASK

Produce a comprehensive, enterprise-level technical documentation report in Markdown.
You MUST document EVERY single file listed below — do not skip any:

{file_list}

Use the following structure exactly:

---

# {repo_name} — Technical Documentation

## 1. Executive Summary
Describe what this project does, its core purpose, key capabilities, and intended users (2–3 paragraphs).

## 2. Architecture Overview
Describe the system architecture, major components, data flow, and design patterns.

**Required:** Include a Mermaid architecture diagram using this exact format:
```mermaid
graph TD
    A[Component A] --> B[Component B]
```
Use `graph TD` or `graph LR` with clear, labelled nodes and edges showing how the major parts connect.

## 3. Data Flow Diagram
Show how data moves through the system end-to-end (e.g. user request → processing → response).

**Required:** Include a Mermaid sequence diagram:
```mermaid
sequenceDiagram
    participant User
    participant Frontend
    User->>Frontend: Action
```

## 4. Technology Stack
A table listing every language, framework, library, and tool used (with versions from package files where available).

## 5. Project Structure
A fully annotated directory tree. For every file and folder, explain what it contains or does.

## 6. Module-by-Module Documentation
For EVERY file, provide a subsection:

### `<file_path>`
**Purpose:** What this module does.
**Exports / Key symbols:** List every exported function, class, type, constant with a one-line description.
**Dependencies:** What it imports (internal and external).
**Notes:** Any non-obvious patterns, important logic, or caveats.

## 7. API Reference
For every HTTP endpoint (route, method, handler), provide:
- Method + path
- Auth required (yes/no)
- Request body / query params
- Response schema
- Example request/response

## 8. Data Models & Schemas
Document every database model, TypeScript interface, Pydantic model, or important type.

**Required:** If the project has data models or a DB schema, include a Mermaid ER diagram:
```mermaid
erDiagram
    USER ||--o{{ REPO : owns
    USER {{ string id, string name }}
    REPO {{ string id, string name }}
```

## 9. Configuration & Environment Variables
A table of every environment variable: name, description, required/optional, default value.

## 10. Dependencies Analysis
Group dependencies (from package.json, requirements.txt, etc.) by purpose and explain what each group does.

## 11. Security & Authentication
Describe the auth system, token handling, middleware, validation, and any security considerations.

## 12. Development Setup Guide
Step-by-step instructions to clone, configure, and run the project locally.

## 13. Deployment Guide
Instructions for production deployment. Mention any Docker, CI/CD, or cloud configuration.

---

Write in professional technical prose. Be thorough — every file must appear in Section 6.
Use markdown tables, fenced code blocks with language tags, and Mermaid diagrams as specified.
Every diagram MUST use the ```mermaid fence — never use ASCII art for diagrams."""


def _build_batch_prompt(repo_name: str, batch_num: int, total_batches: int, files: List[Dict]) -> str:
    file_blocks = "\n".join(_file_block(f) for f in files)
    file_list = "\n".join(f"- {f['file_path']}" for f in files)

    return f"""You are documenting part {batch_num} of {total_batches} of the project "{repo_name}".

## SOURCE FILES IN THIS BATCH

{file_blocks}

---

## TASK

For EVERY file in this batch, produce a detailed documentation entry.
Files to document:
{file_list}

Use this exact format for each file:

### `<file_path>`
**Purpose:** What this module does.
**Exports / Key symbols:** Every exported function, class, type, constant with a one-line description.
**Dependencies:** Imports used (internal and external).
**Notes:** Any non-obvious logic, patterns, or important caveats.

Document ALL {len(files)} files. Do not skip any."""


def _build_merge_prompt(
    repo_name: str,
    github_url: str,
    all_files: List[Dict],
    module_sections: List[str],
) -> str:
    source_line = f"Source: {github_url}" if github_url else ""
    file_list = "\n".join(f"- {f['file_path']}" for f in all_files)
    modules_combined = "\n\n---BATCH SEPARATOR---\n\n".join(module_sections)

    config_files = [f for f in all_files if f["file_path"].endswith(
        (".json", ".yaml", ".yml", ".toml", ".env.example", ".txt", ".md", "Dockerfile")
    )]
    config_blocks = "\n".join(_file_block(f) for f in config_files[:20])

    return f"""You are a senior software architect writing the final enterprise documentation for "{repo_name}".

{source_line}

## CONFIG & MANIFEST FILES (for stack/env analysis)
{config_blocks}

## PRE-GENERATED MODULE DOCUMENTATION (from all {len(all_files)} files)
{modules_combined}

## COMPLETE FILE LIST
{file_list}

---

## TASK

Using the module documentation above, produce the complete enterprise documentation report in Markdown:

---

# {repo_name} — Technical Documentation

## 1. Executive Summary
## 2. Architecture Overview
Include a Mermaid architecture diagram (```mermaid graph TD ...```) showing major components and their connections.
## 3. Data Flow Diagram
Include a Mermaid sequence diagram (```mermaid sequenceDiagram ...```) showing end-to-end data flow.
## 4. Technology Stack (table with versions)
## 5. Project Structure (annotated directory tree for all {len(all_files)} files)
## 6. Module-by-Module Documentation
(Incorporate and refine all the pre-generated module docs above — every file must appear)
## 7. API Reference (all endpoints with request/response)
## 8. Data Models & Schemas
Include a Mermaid ER diagram (```mermaid erDiagram ...```) if data models exist.
## 9. Configuration & Environment Variables (table)
## 10. Dependencies Analysis
## 11. Security & Authentication
## 12. Development Setup Guide
## 13. Deployment Guide

Be thorough. Every file in the list must appear in Section 6.
Use markdown tables, fenced code blocks with language tags, and Mermaid diagrams as required.
NEVER use ASCII art for diagrams — always use ```mermaid fences."""


async def _sleep_with_progress(seconds: int, on_progress: Optional[Callable[[str], None]]) -> None:
    """Sleep for `seconds`, emitting a countdown every 10s so the UI stays alive."""
    remaining = seconds
    while remaining > 0:
        chunk = min(10, remaining)
        await asyncio.sleep(chunk)
        remaining -= chunk
        if remaining > 0 and on_progress:
            on_progress(f"Rate-limit cooldown… {remaining}s remaining")


async def generate_report(
    repository_id: str,
    local_path: str,
    upload_type: str,
    repo_name: str = "",
    github_url: str = "",
    on_progress: Optional[Callable[[str], None]] = None,
) -> Dict:
    def _emit(msg: str) -> None:
        logger.info(msg)
        if on_progress:
            on_progress(msg)

    resolved_path = local_path

    if upload_type == "zip" and local_path.endswith(".zip"):
        extract_dir = os.path.join(settings.UPLOAD_DIR, "extracted")
        _emit("Extracting ZIP archive…")
        resolved_path = await asyncio.to_thread(
            extract_zip, local_path, extract_dir, repository_id
        )
        logger.info(f"Extracted ZIP to {resolved_path}")

    if not os.path.exists(resolved_path):
        raise FileNotFoundError(f"Path does not exist: {resolved_path}")

    _emit("Scanning repository files…")
    # Run sync file-system walk in a thread — can take 30s+ for large repos
    files = await asyncio.to_thread(parse_directory, resolved_path)
    if not files:
        raise ValueError("No supported files found in repository")

    file_count = len(files)
    total_chars = sum(len(f["content"]) + len(f["file_path"]) for f in files)
    logger.info(f"Parsed {file_count} files, {total_chars:,} chars (~{total_chars // CHARS_PER_TOKEN:,} tokens)")

    name = repo_name or repository_id

    total_tokens = 0
    start_ms = int(time.time() * 1000)

    if total_chars <= MAX_BATCH_CHARS:
        _emit(f"Generating documentation for {file_count} files…")
        prompt = _build_full_prompt(name, github_url, files)
        report, tokens = await _call_gemini(prompt)
        total_tokens += tokens
    else:
        batches = _split_into_batches(files)
        logger.info(f"Multi-batch: {len(batches)} batches for {file_count} files ({INTER_BATCH_DELAY}s between calls)")

        module_sections: List[str] = []
        for i, batch in enumerate(batches, 1):
            _emit(f"Processing batch {i} of {len(batches)} ({len(batch)} files)…")
            prompt = _build_batch_prompt(name, i, len(batches), batch)
            section, tokens = await _call_gemini(prompt)
            total_tokens += tokens
            module_sections.append(section)

            if i < len(batches):
                _emit(f"Batch {i} done — cooling down before next batch…")
                await _sleep_with_progress(INTER_BATCH_DELAY, on_progress)

        _emit("Merging batch reports into final document…")
        await _sleep_with_progress(INTER_BATCH_DELAY, on_progress)
        merge_prompt = _build_merge_prompt(name, github_url, files, module_sections)
        report, tokens = await _call_gemini(merge_prompt)
        total_tokens += tokens

    generation_time_ms = int(time.time() * 1000) - start_ms
    logger.info(f"Report generated: {len(report):,} chars | {total_tokens:,} tokens | {generation_time_ms / 1000:.1f}s")

    # Collect static file metrics
    _emit("Analysing code metrics…")
    file_stats = compute_file_metrics(files)
    file_stats["file_count"] = file_count

    # AI-generated quality scores (small separate call)
    code_metrics = await generate_code_metrics(report, file_stats)
    if code_metrics:
        file_stats.update(code_metrics)

    return {
        "file_count": file_count,
        "report": report,
        "token_count": total_tokens,
        "generation_time_ms": generation_time_ms,
        "metrics": file_stats,
    }


MAX_CHAT_REPORT_CHARS = 200_000  # fallback truncation if RAG index not ready


async def generate_code_metrics(report: str, file_stats: Dict) -> Optional[Dict]:
    """Ask Gemini to score the codebase and return structured JSON metrics."""
    prompt = f"""Analyse this codebase documentation and return ONLY a valid JSON object — no markdown fences, no explanation.

FILE STATS:
- Total files: {file_stats.get('file_count', 0)}
- Total lines: {file_stats.get('total_lines', 0)}
- Languages: {file_stats.get('language_breakdown', {})}

DOCUMENTATION (first 25 000 chars):
{report[:25000]}

Return exactly this JSON structure:
{{
  "security_score": <integer 0-100, auth/input-validation/secrets handling>,
  "quality_score": <integer 0-100, patterns/error-handling/structure>,
  "documentation_score": <integer 0-100, comments/README/API docs>,
  "test_coverage_score": <integer 0-100, estimated from test file presence>,
  "complexity": "<low|medium|high>",
  "maintainability": "<low|medium|high>",
  "key_risks": ["<risk 1>", "<risk 2>", "<risk 3>"],
  "strengths": ["<strength 1>", "<strength 2>", "<strength 3>"],
  "summary": "<2-sentence overall assessment>"
}}"""

    try:
        text, _ = await _call_gemini(
            prompt=prompt,
            temperature=0.1,
            max_output_tokens=600,
            max_retries=2,
        )
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            return json.loads(match.group())
    except Exception as e:
        logger.warning(f"Metrics generation failed (non-fatal): {e}")
    return None


async def generate_chat_reply(report: str, repository_id: str, history: List[Dict], message: str) -> str:
    """Answer a question using RAG (ChromaDB retrieval) with full-report fallback."""
    # Try RAG retrieval first — much cheaper than sending the full report
    context_text: Optional[str] = None
    try:
        from services.rag_service import retrieve
        chunks = await retrieve(repository_id, message, top_k=5)
        if chunks:
            context_text = "\n\n---\n\n".join(chunks)
            logger.info(f"[RAG] {len(chunks)} chunks retrieved for {repository_id}")
    except Exception as e:
        logger.warning(f"[RAG] retrieval error, falling back to full report: {e}")

    if context_text:
        system_instruction = (
            "You are an expert software engineering assistant. "
            "Answer questions based on the repository documentation excerpts provided. "
            "Be concise, precise, and cite specific sections when helpful. "
            "If the answer is not in the provided excerpts, say so clearly."
            f"\n\n--- RELEVANT DOCUMENTATION EXCERPTS ---\n{context_text}"
        )
    else:
        # Fallback: truncated full report (used when RAG index not yet built)
        report_truncated = report[:MAX_CHAT_REPORT_CHARS]
        if len(report) > MAX_CHAT_REPORT_CHARS:
            report_truncated += "\n\n[Report truncated.]"
        system_instruction = (
            "You are an expert software engineering assistant. "
            "Answer questions based on the repository documentation provided. "
            "Be concise and precise."
            f"\n\n--- REPOSITORY DOCUMENTATION ---\n{report_truncated}"
        )

    contents = []
    for turn in history[-10:]:
        role = "user" if turn["role"] == "user" else "model"
        contents.append(types.Content(role=role, parts=[types.Part(text=turn["content"])]))
    contents.append(types.Content(role="user", parts=[types.Part(text=message)]))

    reply, _ = await _call_gemini(
        prompt="",
        contents=contents,
        system_instruction=system_instruction,
        temperature=0.3,
        max_output_tokens=4096,
        max_retries=2,
    )
    return reply
