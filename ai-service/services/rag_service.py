import asyncio
import os
import re
from typing import List

import chromadb

from utils.config import settings
from utils.logger import get_logger

logger = get_logger(__name__)

CHROMA_PATH = os.path.join(settings.UPLOAD_DIR, "chroma")
MAX_CHUNK_CHARS = 6000   # ~1500 tokens per chunk — fits well inside embedding limits
EMBED_MODEL = "text-embedding-004"
EMBED_BATCH = 50         # embed up to 50 chunks per API call


def _chroma() -> chromadb.ClientAPI:
    os.makedirs(CHROMA_PATH, exist_ok=True)
    return chromadb.PersistentClient(path=CHROMA_PATH)


def _col_name(repository_id: str) -> str:
    # Collection names: 3-63 chars, alphanumeric + hyphens only
    return f"r-{repository_id}"


def _chunk_report(report: str) -> List[dict]:
    """Split the Markdown report on H1/H2/H3 headings into focused chunks."""
    lines = report.split("\n")
    chunks: List[dict] = []
    heading = "Overview"
    body: List[str] = []

    for line in lines:
        m = re.match(r"^(#{1,3}) (.+)", line)
        if m:
            text = "\n".join(body).strip()
            if text:
                chunks.append({"heading": heading, "text": f"# {heading}\n{text}"})
            heading = m.group(2).strip()
            body = []
        else:
            body.append(line)

    text = "\n".join(body).strip()
    if text:
        chunks.append({"heading": heading, "text": f"# {heading}\n{text}"})

    # Cap each chunk so embedding API doesn't reject oversized inputs
    for c in chunks:
        c["text"] = c["text"][:MAX_CHUNK_CHARS]

    return [c for c in chunks if c["text"].strip()]


async def _embed(texts: List[str]) -> List[List[float]]:
    """Embed a list of texts using text-embedding-004, in batches."""
    from services.report_service import _get_client
    client = _get_client()
    all_vecs: List[List[float]] = []

    for i in range(0, len(texts), EMBED_BATCH):
        batch = texts[i : i + EMBED_BATCH]
        resp = await client.aio.models.embed_content(
            model=EMBED_MODEL,
            contents=batch,
        )
        all_vecs.extend([e.values for e in resp.embeddings])

    return all_vecs


async def build_index(repository_id: str, report: str) -> int:
    """Chunk report → embed → persist to ChromaDB. Returns chunk count."""
    chunks = _chunk_report(report)
    if not chunks:
        return 0

    texts = [c["text"] for c in chunks]
    embeddings = await _embed(texts)

    db = _chroma()
    name = _col_name(repository_id)

    # Drop + recreate so re-indexing is always idempotent
    try:
        db.delete_collection(name)
    except Exception:
        pass

    col = db.create_collection(name, metadata={"hnsw:space": "cosine"})
    col.add(
        ids=[f"c{i}" for i in range(len(chunks))],
        embeddings=embeddings,
        documents=texts,
        metadatas=[{"heading": c["heading"]} for c in chunks],
    )

    logger.info(f"[RAG] Indexed {len(chunks)} chunks for {repository_id}")
    return len(chunks)


async def retrieve(repository_id: str, question: str, top_k: int = 5) -> List[str]:
    """Embed question and return the top-k most relevant report chunks."""
    vecs = await _embed([question])
    q_vec = vecs[0]

    db = _chroma()
    name = _col_name(repository_id)

    try:
        col = db.get_collection(name)
        count = col.count()
        if count == 0:
            return []
        results = col.query(
            query_embeddings=[q_vec],
            n_results=min(top_k, count),
        )
        return results["documents"][0] if results["documents"] else []
    except Exception as e:
        logger.warning(f"[RAG] retrieve failed for {repository_id}: {e}")
        return []


def delete_index(repository_id: str) -> None:
    """Remove the ChromaDB collection for a repo (called on repo delete)."""
    db = _chroma()
    try:
        db.delete_collection(_col_name(repository_id))
        logger.info(f"[RAG] Deleted index for {repository_id}")
    except Exception:
        pass
