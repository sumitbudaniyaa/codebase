import os
import zipfile
import shutil
import tempfile
from pathlib import Path
from typing import List, Dict, Optional
import chardet
import git

from utils.logger import get_logger

logger = get_logger(__name__)

SUPPORTED_EXTENSIONS = {
    ".js", ".jsx", ".ts", ".tsx",
    ".py", ".java", ".cpp", ".c", ".h", ".hpp",
    ".go", ".rs", ".rb", ".php", ".cs", ".swift",
    ".json", ".yaml", ".yml", ".toml", ".env.example",
    ".md", ".mdx", ".txt",
    ".html", ".css", ".scss", ".sass",
    ".sh", ".bash", ".zsh",
    ".sql", ".graphql", ".proto",
    ".dockerfile", ".Dockerfile",
}

IGNORE_DIRS = {
    "node_modules", ".git", "dist", "build", ".next",
    "__pycache__", ".pytest_cache", "coverage", ".nyc_output",
    "vendor", ".venv", "venv", "env", ".env",
    ".idea", ".vscode", "target", "out", ".cache",
    "logs", "tmp", ".tmp", ".DS_Store",
}

IGNORE_FILES = {
    ".DS_Store", "Thumbs.db", "*.min.js", "*.min.css",
    "package-lock.json", "yarn.lock", "pnpm-lock.yaml",
    "*.log", "*.pyc", "*.pyo",
}

MAX_FILE_SIZE = 500 * 1024  # 500KB per file


def should_ignore_path(path: str) -> bool:
    parts = Path(path).parts
    for part in parts:
        if part in IGNORE_DIRS:
            return True
    return False


def should_include_file(file_path: str) -> bool:
    path = Path(file_path)

    if path.name.startswith(".") and path.suffix not in {".env.example", ".gitignore"}:
        return False

    if path.suffix.lower() in SUPPORTED_EXTENSIONS:
        return True

    if path.name in {"Dockerfile", "Makefile", "Procfile", "Rakefile"}:
        return True

    return False


def read_file_safely(file_path: str) -> Optional[str]:
    try:
        size = os.path.getsize(file_path)
        if size > MAX_FILE_SIZE or size == 0:
            return None

        with open(file_path, "rb") as f:
            raw = f.read()

        detected = chardet.detect(raw)
        encoding = detected.get("encoding") or "utf-8"

        try:
            return raw.decode(encoding)
        except (UnicodeDecodeError, LookupError):
            return raw.decode("utf-8", errors="ignore")
    except Exception as e:
        logger.warning(f"Failed to read {file_path}: {e}")
        return None


def parse_directory(base_path: str) -> List[Dict]:
    files = []
    base = Path(base_path)

    for root, dirs, filenames in os.walk(base_path):
        # Filter ignored dirs in-place to prevent recursion
        dirs[:] = [
            d for d in dirs
            if d not in IGNORE_DIRS and not d.startswith(".")
        ]

        rel_root = Path(root).relative_to(base)

        for filename in filenames:
            full_path = os.path.join(root, filename)
            rel_path = str(rel_root / filename)

            if should_ignore_path(rel_path):
                continue

            if not should_include_file(full_path):
                continue

            content = read_file_safely(full_path)
            if content is None:
                continue

            ext = Path(filename).suffix.lower()
            language = detect_language(ext, filename)

            files.append({
                "file_path": rel_path,
                "content": content,
                "language": language,
                "size": len(content),
            })

    logger.info(f"Parsed {len(files)} files from {base_path}")
    return files


def clone_github_repo(github_url: str, clone_dir: str, repo_id: str) -> str:
    dest = os.path.join(clone_dir, repo_id)
    if os.path.exists(dest):
        shutil.rmtree(dest)

    os.makedirs(clone_dir, exist_ok=True)
    logger.info(f"Cloning {github_url} → {dest}")
    git.Repo.clone_from(github_url, dest, depth=1)
    return dest


def extract_zip(zip_path: str, extract_dir: str, repo_id: str) -> str:
    dest = os.path.join(extract_dir, repo_id)
    if os.path.exists(dest):
        shutil.rmtree(dest)

    os.makedirs(dest, exist_ok=True)

    with zipfile.ZipFile(zip_path, "r") as zf:
        zf.extractall(dest)

    # If zip contains a single top-level folder, use that
    contents = os.listdir(dest)
    if len(contents) == 1 and os.path.isdir(os.path.join(dest, contents[0])):
        return os.path.join(dest, contents[0])

    return dest


def compute_file_metrics(files: List[Dict]) -> Dict:
    """Compute static metrics from the parsed file list."""
    total_lines = 0
    lang_counts: Dict[str, int] = {}

    for f in files:
        total_lines += f["content"].count("\n") + 1
        lang = f["language"].capitalize()
        lang_counts[lang] = lang_counts.get(lang, 0) + 1

    # Sort languages by file count descending
    sorted_langs = dict(sorted(lang_counts.items(), key=lambda x: -x[1]))
    return {"total_lines": total_lines, "language_breakdown": sorted_langs}


def detect_language(ext: str, filename: str) -> str:
    lang_map = {
        ".py": "python", ".js": "javascript", ".jsx": "javascript",
        ".ts": "typescript", ".tsx": "typescript", ".java": "java",
        ".cpp": "cpp", ".c": "c", ".h": "c", ".hpp": "cpp",
        ".go": "go", ".rs": "rust", ".rb": "ruby", ".php": "php",
        ".cs": "csharp", ".swift": "swift", ".kt": "kotlin",
        ".json": "json", ".yaml": "yaml", ".yml": "yaml",
        ".toml": "toml", ".md": "markdown", ".mdx": "markdown",
        ".html": "html", ".css": "css", ".scss": "scss",
        ".sh": "bash", ".bash": "bash", ".zsh": "bash",
        ".sql": "sql", ".graphql": "graphql",
    }

    if filename in {"Dockerfile", "dockerfile"}:
        return "dockerfile"

    return lang_map.get(ext.lower(), "text")
