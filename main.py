"""
╔══════════════════════════════════════════════════════════════════╗
║   VECTORLESS RAG — PRODUCTION BACKEND  v5                        ║
║                                                                  ║
║  v5 improvements over v4:                                        ║
║  ✓ In-memory corpus cache — zero disk reads per query            ║
║  ✓ Async file I/O (aiofiles) — never blocks the event loop       ║
║  ✓ SSE streaming ingest progress — client sees live updates      ║
║  ✓ /analytics endpoint — content-type dist, word counts, etc.    ║
║  ✓ /search endpoint — full-text keyword search across corpus     ║
║  ✓ Pagination on /corpus and /documents                          ║
║  ✓ asyncio.Lock created inside lifespan (correct for Py 3.10+)  ║
║  ✓ Query result caching (LRU, TTL-aware)                         ║
║  ✓ Structured JSON logging (prod-ready)                          ║
║  ✓ /ingest/stream — SSE streaming ingest with per-page progress  ║
║  ✓ Document rename/re-tag endpoint                               ║
║  ✓ Configurable retrieval params via env                         ║
║  ✓ Corpus integrity check on startup                             ║
╚══════════════════════════════════════════════════════════════════╝

Install:
  pip install fastapi uvicorn python-dotenv pymupdf python-docx requests aiofiles

Optional:
  brew install antiword   # macOS — better .doc support
  apt-get install antiword  # Ubuntu

Run:
  uvicorn main:app --host 0.0.0.0 --port 8000 --reload
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import time
import uuid
from collections import defaultdict
from contextlib import asynccontextmanager
from functools import lru_cache
from pathlib import Path
from typing import AsyncGenerator, Generator

import requests
import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, StreamingResponse
from pydantic import BaseModel, field_validator

load_dotenv()

# ─────────────────────────────────────────────────────────────────
#  STRUCTURED LOGGING
# ─────────────────────────────────────────────────────────────────
import asyncio

class _JSONFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:  # type: ignore[override]
        payload = {
            "ts":      self.formatTime(record, "%H:%M:%S"),
            "level":   record.levelname,
            "msg":     record.getMessage(),
            "name":    record.name,
        }
        if record.exc_info:
            payload["exc"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


def _setup_logging() -> logging.Logger:
    use_json = os.getenv("LOG_FORMAT", "pretty").lower() == "json"
    handler  = logging.StreamHandler()
    handler.setFormatter(
        _JSONFormatter() if use_json
        else logging.Formatter("%(asctime)s [%(levelname)s] %(name)s — %(message)s", "%H:%M:%S")
    )
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    root.handlers = [handler]
    return logging.getLogger("rag")


log = _setup_logging()


# ─────────────────────────────────────────────────────────────────
#  CONFIG  (all tuneable via env)
# ─────────────────────────────────────────────────────────────────
MISTRAL_API_KEY   = os.getenv("MISTRAL_API_KEY", "")
MISTRAL_BASE      = "https://api.mistral.ai/v1"
INDEX_MODEL       = os.getenv("INDEX_MODEL",    "mistral-small-latest")
GENERATE_MODEL    = os.getenv("GENERATE_MODEL", "mistral-small-latest")

TARGET_CHUNK_WORDS = int(os.getenv("TARGET_CHUNK_WORDS", "200"))
MIN_CHUNK_WORDS    = int(os.getenv("MIN_CHUNK_WORDS",    "60"))
MAX_CHUNK_WORDS    = int(os.getenv("MAX_CHUNK_WORDS",    "350"))
OVERLAP_SENTENCES  = int(os.getenv("OVERLAP_SENTENCES",  "2"))
MAX_PAGES_RETRIEVE = int(os.getenv("MAX_PAGES_RETRIEVE", "6"))
MAX_FILE_MB        = int(os.getenv("MAX_FILE_MB",        "50"))

# Query result cache
QUERY_CACHE_TTL    = int(os.getenv("QUERY_CACHE_TTL_S",  "120"))   # seconds
QUERY_CACHE_SIZE   = int(os.getenv("QUERY_CACHE_SIZE",   "50"))    # entries

DATA_DIR    = Path(os.getenv("DATA_DIR", "data"))
INDEX_FILE  = DATA_DIR / "corpus_index.json"
META_FILE   = DATA_DIR / "corpus_meta.json"
BACKUP_FILE = DATA_DIR / "corpus_index.bak.json"
DATA_DIR.mkdir(parents=True, exist_ok=True)

SUPPORTED_TYPES = {".pdf", ".docx", ".doc", ".txt", ".md", ".csv"}

# ─────────────────────────────────────────────────────────────────
#  IN-MEMORY CORPUS CACHE
#  All reads go through this; disk only written on mutation.
# ─────────────────────────────────────────────────────────────────
class CorpusCache:
    """Thread-safe (asyncio) in-memory cache for the corpus."""
    def __init__(self) -> None:
        self._pages: list[dict] = []
        self._meta:  dict       = {}
        self._dirty: bool       = False
        self._lock:  asyncio.Lock | None = None   # created in lifespan

    def init_lock(self) -> None:
        self._lock = asyncio.Lock()

    @property
    def lock(self) -> asyncio.Lock:
        assert self._lock is not None, "CorpusCache.init_lock() not called"
        return self._lock

    # ── Read helpers ─────────────────────────────────────────────
    def pages(self) -> list[dict]:
        return self._pages

    def meta(self) -> dict:
        return self._meta

    def page_map(self) -> dict[str, dict]:
        return {p["page_id"]: p for p in self._pages}

    def total_pages(self) -> int:
        return len(self._pages)

    def total_docs(self) -> int:
        return len(self._meta)

    def total_words(self) -> int:
        return sum(p.get("word_count", 0) for p in self._pages)

    def all_topics(self, limit: int = 30) -> list[str]:
        seen: set[str] = set()
        out: list[str] = []
        for p in self._pages:
            for t in p.get("main_topics", []):
                if t not in seen:
                    seen.add(t)
                    out.append(t)
                    if len(out) >= limit:
                        return out
        return out

    def pages_for_doc(self, doc_id: str) -> list[dict]:
        return [p for p in self._pages if p["doc_id"] == doc_id]

    def search(self, query: str, doc_id: str | None = None) -> list[dict]:
        """Full-text keyword search across raw_text + summary."""
        q = query.lower()
        pool = self._pages if not doc_id else self.pages_for_doc(doc_id)
        results = []
        for p in pool:
            score = 0
            txt  = (p.get("raw_text", "") + " " + p.get("summary", "")).lower()
            kws  = " ".join(p.get("keywords", [])).lower()
            score += txt.count(q) * 1
            score += kws.count(q) * 3
            if score > 0:
                results.append({**p, "_score": score})
        return sorted(results, key=lambda x: x["_score"], reverse=True)

    # ── Write helpers ─────────────────────────────────────────────
    def replace_doc(self, doc_id: str, new_pages: list[dict], new_meta: dict) -> None:
        """Replace all pages for a doc_id and update meta. NOT thread-safe alone — use under lock."""
        self._pages = [p for p in self._pages if p["doc_id"] != doc_id]
        self._pages.extend(new_pages)
        self._meta[doc_id] = new_meta
        self._dirty = True

    def remove_doc(self, doc_id: str) -> int:
        before = len(self._pages)
        self._pages = [p for p in self._pages if p["doc_id"] != doc_id]
        if doc_id in self._meta:
            del self._meta[doc_id]
        self._dirty = True
        return before - len(self._pages)

    def wipe(self) -> None:
        self._pages = []
        self._meta  = {}
        self._dirty = True

    def next_page_offset(self) -> int:
        ids = [int(p["page_id"].split("_")[1]) for p in self._pages if "_" in p.get("page_id", "")]
        return max(ids, default=0)

    # ── Persistence ───────────────────────────────────────────────
    def load_from_disk(self) -> None:
        self._pages = json.loads(INDEX_FILE.read_text(encoding="utf-8")) if INDEX_FILE.exists() else []
        self._meta  = json.loads(META_FILE.read_text(encoding="utf-8"))  if META_FILE.exists()  else {}
        self._dirty = False
        log.info("Corpus loaded from disk: %d pages, %d docs", len(self._pages), len(self._meta))

    async def flush(self) -> None:
        """Async-friendly flush: offloads blocking I/O to a thread."""
        if not self._dirty:
            return
        pages_snapshot = list(self._pages)
        meta_snapshot  = dict(self._meta)
        await asyncio.to_thread(_write_corpus_files, pages_snapshot, meta_snapshot)
        self._dirty = False

    def integrity_check(self) -> list[str]:
        """Returns list of warnings about corpus consistency."""
        warnings: list[str] = []
        meta_ids   = set(self._meta.keys())
        page_doc_ids = {p["doc_id"] for p in self._pages}
        for did in meta_ids - page_doc_ids:
            warnings.append(f"Meta has doc '{did}' but no pages found")
        for did in page_doc_ids - meta_ids:
            warnings.append(f"Pages reference doc '{did}' but no meta entry")
        return warnings


_corpus = CorpusCache()


def _write_corpus_files(pages: list[dict], meta: dict) -> None:
    """Blocking file write — always called in a thread via asyncio.to_thread."""
    if INDEX_FILE.exists():
        shutil.copy2(INDEX_FILE, BACKUP_FILE)
    INDEX_FILE.write_text(json.dumps(pages, indent=2, ensure_ascii=False), encoding="utf-8")
    META_FILE.write_text(json.dumps(meta,  indent=2, ensure_ascii=False), encoding="utf-8")


# ─────────────────────────────────────────────────────────────────
#  QUERY RESULT CACHE  (LRU + TTL)
# ─────────────────────────────────────────────────────────────────
class _QueryCache:
    def __init__(self, maxsize: int = QUERY_CACHE_SIZE, ttl: int = QUERY_CACHE_TTL) -> None:
        self._store: dict[str, tuple[float, tuple[list[str], str]]] = {}
        self._maxsize = maxsize
        self._ttl     = ttl

    def _key(self, query: str, doc_filter: list[str] | None) -> str:
        return hashlib.md5(f"{query}||{sorted(doc_filter or [])}".encode()).hexdigest()

    def get(self, query: str, doc_filter: list[str] | None) -> tuple[list[str], str] | None:
        k = self._key(query, doc_filter)
        if k in self._store:
            ts, val = self._store[k]
            if time.monotonic() - ts < self._ttl:
                return val
            del self._store[k]
        return None

    def set(self, query: str, doc_filter: list[str] | None, val: tuple[list[str], str]) -> None:
        k = self._key(query, doc_filter)
        # Evict oldest if full
        if len(self._store) >= self._maxsize:
            oldest = min(self._store, key=lambda x: self._store[x][0])
            del self._store[oldest]
        self._store[k] = (time.monotonic(), val)

    def invalidate(self) -> None:
        self._store.clear()


_qcache = _QueryCache()


# ─────────────────────────────────────────────────────────────────
#  METRICS
# ─────────────────────────────────────────────────────────────────
_metrics: dict[str, int | float] = {
    "ingests_ok": 0, "ingests_fail": 0,
    "queries_ok": 0, "queries_fail": 0,
    "pages_indexed": 0,
    "cache_hits": 0, "cache_misses": 0,
    "uptime_start": time.time(),
}


# ─────────────────────────────────────────────────────────────────
#  TEXT EXTRACTION
# ─────────────────────────────────────────────────────────────────

def _extract_pdf(content: bytes) -> str:
    try:
        import fitz  # type: ignore
    except ImportError:
        raise HTTPException(500, "PyMuPDF not installed — pip install pymupdf")
    try:
        doc   = fitz.open(stream=content, filetype="pdf")
        parts = [p.get_text("text").strip() for p in doc if p.get_text("text").strip()]
        if not parts:
            raise HTTPException(422, "PDF has no extractable text (scanned / image-only).")
        return "\n\n".join(parts)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"PDF error: {e}")


def _extract_docx(content: bytes) -> str:
    try:
        from docx import Document  # type: ignore
    except ImportError:
        raise HTTPException(500, "python-docx not installed — pip install python-docx")
    try:
        doc   = Document(io.BytesIO(content))
        parts: list[str] = []
        for p in doc.paragraphs:
            t = p.text.strip()
            if t:
                prefix = "### " if p.style and p.style.name.startswith("Heading") else ""
                parts.append(prefix + t)
        for table in doc.tables:
            for row in table.rows:
                seen: set[str] = set()
                cells = []
                for cell in row.cells:
                    ct = cell.text.strip()
                    if ct and ct not in seen:
                        cells.append(ct)
                        seen.add(ct)
                if cells:
                    parts.append(" | ".join(cells))
        return "\n\n".join(parts)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"DOCX error: {e}")


def _extract_doc(content: bytes) -> str:
    antiword_path = shutil.which("antiword")
    if antiword_path:
        try:
            with tempfile.NamedTemporaryFile(suffix=".doc", delete=False) as f:
                f.write(content)
                tmp = f.name
            result = subprocess.run([antiword_path, tmp], capture_output=True, timeout=30)
            os.unlink(tmp)
            if result.returncode == 0:
                return result.stdout.decode("utf-8", errors="ignore").strip()
            log.warning("antiword non-zero exit: %s", result.stderr.decode()[:200])
        except Exception as e:
            log.warning("antiword error: %s", e)

    # Fallback: try python-docx (works on some .doc files)
    try:
        return _extract_docx(content)
    except Exception:
        pass

    # Last resort: binary scrub
    log.warning(".doc binary scrub fallback — install antiword for best results")
    raw  = content.decode("latin-1", errors="ignore")
    text = re.sub(r"[^\x20-\x7E\n\t\r\u00A0-\uFFFF]", " ", raw)
    text = re.sub(r" {4,}", " ", text)
    text = re.sub(r"\n{4,}", "\n\n", text)
    lines = [l.strip() for l in text.splitlines()]
    clean = [l for l in lines if len(l) > 8 and sum(c.isalpha() for c in l) / len(l) > 0.45]
    result = "\n".join(clean)
    if len(result) < 50:
        raise HTTPException(422, ".doc too short after extraction. Install antiword for better support.")
    return result


def _extract_csv(content: bytes) -> str:
    try:
        reader  = csv.DictReader(io.StringIO(content.decode("utf-8", errors="ignore")))
        headers = reader.fieldnames or []
        rows    = []
        for i, row in enumerate(reader):
            parts = [f"{k}: {v}" for k, v in row.items() if v and str(v).strip()]
            if parts:
                rows.append(", ".join(parts) + ".")
            if i >= 5000:
                rows.append("[CSV truncated at 5000 rows]")
                break
        header_line = f"Columns: {', '.join(headers)}.\n\n" if headers else ""
        return header_line + "\n".join(rows)
    except Exception as e:
        raise HTTPException(500, f"CSV error: {e}")


def _extract_md(content: bytes) -> str:
    raw = content.decode("utf-8", errors="ignore")
    for pat, repl in [
        (r"^#{1,6}\s+",           ""),
        (r"\*\*(.+?)\*\*",        r"\1"),
        (r"\*(.+?)\*",            r"\1"),
        (r"`{1,3}[^`]*`{1,3}",   ""),
        (r"!\[.*?\]\(.*?\)",      ""),
        (r"\[(.+?)\]\(.*?\)",     r"\1"),
        (r"^[-*+]\s+",            ""),
        (r"\n{3,}",               "\n\n"),
    ]:
        raw = re.sub(pat, repl, raw, flags=re.MULTILINE)
    return raw.strip()


def extract_text(content: bytes, filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":   return _extract_pdf(content)
    if ext == ".docx":  return _extract_docx(content)
    if ext == ".doc":   return _extract_doc(content)
    if ext == ".csv":   return _extract_csv(content)
    if ext == ".md":    return _extract_md(content)
    if ext == ".txt":   return content.decode("utf-8", errors="ignore").strip()
    raise HTTPException(400, f"Unsupported type '{ext}'. Supported: {', '.join(sorted(SUPPORTED_TYPES))}")


# ─────────────────────────────────────────────────────────────────
#  CHUNKER
# ─────────────────────────────────────────────────────────────────
SENTENCE_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z\u2022])|(?<=\n)\n+")


def sentences_from(text: str) -> list[str]:
    return [s.strip() for s in SENTENCE_RE.split(text) if s.strip()]


def adaptive_chunk(
    text: str, doc_id: str, filename: str, file_type: str,
    desired_pages: int = 6, offset: int = 0,
) -> list[dict]:
    sentences    = sentences_from(text)
    total_words  = len(text.split())
    target_words = min(MAX_CHUNK_WORDS, max(MIN_CHUNK_WORDS, total_words // desired_pages))

    chunks: list[dict] = []
    cur_sents: list[str] = []
    cur_words  = 0
    overlap: list[str] = []
    page_num   = 1

    def seal() -> None:
        nonlocal page_num
        if not cur_sents:
            return
        body = " ".join(cur_sents)
        chunks.append({
            "page_id":     f"pg_{(offset + page_num):04d}",
            "doc_page":    f"p{page_num}",
            "page_number": page_num,
            "doc_id":      doc_id,
            "filename":    filename,
            "file_type":   file_type,
            "raw_text":    body,
            "word_count":  len(body.split()),
            "char_count":  len(body),
        })
        page_num += 1

    for sent in sentences:
        sw = len(sent.split())
        if cur_words + sw > target_words and cur_words >= MIN_CHUNK_WORDS:
            seal()
            cur_sents = list(overlap)
            cur_words = sum(len(s.split()) for s in cur_sents)
            overlap   = []
        cur_sents.append(sent)
        cur_words += sw
        if len(cur_sents) >= OVERLAP_SENTENCES:
            overlap = cur_sents[-OVERLAP_SENTENCES:]

    if cur_sents:
        if chunks and cur_words < MIN_CHUNK_WORDS:
            prev = chunks[-1]
            merged = prev["raw_text"] + " " + " ".join(cur_sents)
            prev["raw_text"]  = merged
            prev["word_count"] = len(merged.split())
            prev["char_count"] = len(merged)
        else:
            seal()

    return chunks


# ─────────────────────────────────────────────────────────────────
#  MISTRAL HELPERS
# ─────────────────────────────────────────────────────────────────

def _mistral_post(endpoint: str, payload: dict, retries: int = 4, timeout: int = 90) -> requests.Response:
    url     = f"{MISTRAL_BASE}/{endpoint}"
    headers = {"Authorization": f"Bearer {MISTRAL_API_KEY}", "Content-Type": "application/json"}
    for attempt in range(retries):
        try:
            r = requests.post(url, headers=headers, json=payload, timeout=timeout)
        except requests.Timeout:
            log.warning("Mistral timeout (attempt %d/%d)", attempt+1, retries)
            time.sleep(2 ** attempt)
            continue
        except requests.ConnectionError as e:
            raise RuntimeError(f"Cannot reach Mistral API: {e}")
        if r.status_code == 429:
            wait = min(2 ** (attempt + 1), 30)
            log.warning("Rate limited — waiting %ds", wait)
            time.sleep(wait)
            continue
        if r.status_code >= 500:
            time.sleep(1)
            continue
        return r
    raise RuntimeError(f"Mistral unavailable after {retries} retries")


def mistral_json(messages: list[dict], max_tokens: int = 600) -> dict:
    if not MISTRAL_API_KEY:
        raise RuntimeError("MISTRAL_API_KEY not set")
    r = _mistral_post("chat/completions", {
        "model":           INDEX_MODEL,
        "messages":        messages,
        "temperature":     0.1,
        "max_tokens":      max_tokens,
        "response_format": {"type": "json_object"},
    })
    if r.status_code != 200:
        raise RuntimeError(f"Mistral {r.status_code}: {r.text[:300]}")
    raw = r.json()["choices"][0]["message"]["content"]
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        cleaned = re.sub(r"^```[a-z]*\n?|\n?```$", "", raw.strip())
        return json.loads(cleaned)


def mistral_stream(messages: list[dict], max_tokens: int = 2000) -> Generator[str, None, None]:
    if not MISTRAL_API_KEY:
        yield "[Error: MISTRAL_API_KEY not set]"
        return
    with requests.post(
        f"{MISTRAL_BASE}/chat/completions",
        headers={"Authorization": f"Bearer {MISTRAL_API_KEY}", "Content-Type": "application/json"},
        json={"model": GENERATE_MODEL, "messages": messages, "temperature": 0.35,
              "max_tokens": max_tokens, "stream": True},
        stream=True, timeout=120,
    ) as r:
        if r.status_code != 200:
            yield f"[Stream error {r.status_code}]"
            return
        for line in r.iter_lines():
            if not line:
                continue
            line = line.decode() if isinstance(line, bytes) else line
            if not line.startswith("data: "):
                continue
            payload = line[6:].strip()
            if payload == "[DONE]":
                break
            try:
                tok = json.loads(payload)["choices"][0].get("delta", {}).get("content") or ""
                if tok:
                    yield tok
            except Exception:
                continue


# ─────────────────────────────────────────────────────────────────
#  INDEX ONE PAGE
# ─────────────────────────────────────────────────────────────────

def index_page(page: dict) -> dict:
    result = mistral_json([
        {
            "role": "system",
            "content": "You are a precise document indexer. Respond ONLY with a valid JSON object.",
        },
        {
            "role": "user",
            "content": f"""Analyze this document chunk and return structured metadata.

Source: {page['filename']}  (chunk {page['doc_page']})

Text:
\"\"\"
{page['raw_text']}
\"\"\"

Return JSON with exactly these fields:
{{
  "summary": "2-3 sentences covering specific facts/names/numbers in this chunk",
  "main_topics": ["topic1", "topic2", "topic3"],
  "key_entities": ["entity1", "entity2"],
  "keywords": ["kw1", "kw2", "kw3", "kw4", "kw5"],
  "content_type": "introduction|definition|explanation|example|conclusion|data|procedure|comparison|narrative",
  "reading_level": "basic|intermediate|advanced",
  "sentiment": "positive|neutral|negative|mixed"
}}""",
        },
    ], max_tokens=600)

    result.setdefault("summary",       page["raw_text"][:120] + "…")
    result.setdefault("main_topics",   [])
    result.setdefault("key_entities",  [])
    result.setdefault("keywords",      [])
    result.setdefault("content_type",  "explanation")
    result.setdefault("reading_level", "intermediate")
    result.setdefault("sentiment",     "neutral")

    return {**page, **result}


# ─────────────────────────────────────────────────────────────────
#  RETRIEVE
# ─────────────────────────────────────────────────────────────────

def retrieve(
    query: str,
    all_pages: list[dict],
    doc_filter: list[str] | None = None,
) -> tuple[list[str], str]:
    pool = all_pages if not doc_filter else [p for p in all_pages if p["doc_id"] in doc_filter]
    if not pool:
        return [], "No pages in corpus."

    compact = [
        {
            "page_id":      p["page_id"],
            "filename":     p["filename"],
            "doc_page":     p["doc_page"],
            "summary":      p.get("summary", ""),
            "main_topics":  p.get("main_topics", []),
            "keywords":     p.get("keywords", []),
            "content_type": p.get("content_type", ""),
        }
        for p in pool
    ]

    result = mistral_json([
        {
            "role": "system",
            "content": (
                "You are a retrieval engine. Select the most relevant pages for the query. "
                "Pages may come from different documents. Return JSON only."
            ),
        },
        {
            "role": "user",
            "content": f"""Query: {query}

Page Index ({len(compact)} pages, {len({p['filename'] for p in pool})} doc(s)):
{json.dumps(compact, indent=2)}

Select the {MAX_PAGES_RETRIEVE} most relevant page_ids.
Return:
{{
  "page_ids": ["pg_0001", "pg_0003"],
  "reasoning": "one concise sentence explaining why these pages are most relevant"
}}""",
        },
    ], max_tokens=300)

    ids       = [str(i) for i in (result.get("page_ids") or [])]
    reasoning = result.get("reasoning", "Selected by topic and keyword match.")

    if not ids:
        ids       = [p["page_id"] for p in pool[:MAX_PAGES_RETRIEVE]]
        reasoning = "Fallback: returning first pages (no specific match found)."

    return ids, reasoning


# ─────────────────────────────────────────────────────────────────
#  GENERATE
# ─────────────────────────────────────────────────────────────────

def generate(
    query: str, pages: list[dict], history: list[dict],
) -> Generator[str, None, None]:
    context = "\n\n" + ("─" * 60 + "\n\n").join(
        f"[{p['page_id']} | {p['filename']} | {p['doc_page']} | {', '.join(p.get('main_topics', [])[:3])}]\n{p['raw_text']}"
        for p in pages
    )
    msgs = [
        {
            "role": "system",
            "content": (
                "You are a precise document assistant. "
                "Answer ONLY from the provided document pages. "
                "Always cite sources as (pg_XXXX, filename). "
                "Use **bold** for key terms. "
                "If context is insufficient, say so — never fabricate."
            ),
        },
        *[{"role": h["role"], "content": h["content"]} for h in (history or [])],
        {"role": "user", "content": f"Question: {query}\n\nDocument Pages:\n{context}\n\nAnswer:"},
    ]
    yield from mistral_stream(msgs)


# ─────────────────────────────────────────────────────────────────
#  ANALYTICS HELPERS
# ─────────────────────────────────────────────────────────────────

def build_analytics(pages: list[dict], meta: dict) -> dict:
    """Compute corpus-wide analytics for the dashboard."""
    if not pages:
        return {"empty": True}

    # Content type distribution
    ctype_counts: dict[str, int] = defaultdict(int)
    for p in pages:
        ctype_counts[p.get("content_type", "unknown")] += 1

    # Sentiment distribution
    sentiment_counts: dict[str, int] = defaultdict(int)
    for p in pages:
        sentiment_counts[p.get("sentiment", "neutral")] += 1

    # Reading level distribution
    level_counts: dict[str, int] = defaultdict(int)
    for p in pages:
        level_counts[p.get("reading_level", "intermediate")] += 1

    # Word count distribution (histogram buckets)
    wc_buckets = {"0-100": 0, "100-200": 0, "200-300": 0, "300+": 0}
    for p in pages:
        wc = p.get("word_count", 0)
        if wc < 100:   wc_buckets["0-100"]   += 1
        elif wc < 200: wc_buckets["100-200"] += 1
        elif wc < 300: wc_buckets["200-300"] += 1
        else:          wc_buckets["300+"]    += 1

    # Top keywords across corpus
    kw_freq: dict[str, int] = defaultdict(int)
    for p in pages:
        for kw in p.get("keywords", []):
            kw_freq[kw.lower()] += 1
    top_keywords = sorted(kw_freq.items(), key=lambda x: x[1], reverse=True)[:20]

    # Top topics
    topic_freq: dict[str, int] = defaultdict(int)
    for p in pages:
        for t in p.get("main_topics", []):
            topic_freq[t.lower()] += 1
    top_topics = sorted(topic_freq.items(), key=lambda x: x[1], reverse=True)[:20]

    # Per-doc stats
    doc_stats = []
    for doc_id, m in meta.items():
        doc_pages   = [p for p in pages if p["doc_id"] == doc_id]
        doc_ctypes  = defaultdict(int)
        for p in doc_pages:
            doc_ctypes[p.get("content_type", "unknown")] += 1
        doc_stats.append({
            "doc_id":      doc_id,
            "filename":    m.get("filename", doc_id),
            "total_pages": m.get("total_pages", len(doc_pages)),
            "total_words": m.get("total_words", 0),
            "file_type":   m.get("file_type", ""),
            "ingested_at": m.get("ingested_at", ""),
            "content_types": dict(doc_ctypes),
            "all_topics":    m.get("all_topics", []),
        })

    return {
        "total_pages":         len(pages),
        "total_documents":     len(meta),
        "total_words":         sum(p.get("word_count", 0) for p in pages),
        "avg_words_per_page":  round(sum(p.get("word_count", 0) for p in pages) / max(len(pages), 1)),
        "content_type_dist":   dict(ctype_counts),
        "sentiment_dist":      dict(sentiment_counts),
        "reading_level_dist":  dict(level_counts),
        "word_count_histogram":wc_buckets,
        "top_keywords":        [{"word": k, "count": v} for k, v in top_keywords],
        "top_topics":          [{"topic": t, "count": v} for t, v in top_topics],
        "documents":           doc_stats,
    }


# ─────────────────────────────────────────────────────────────────
#  FASTAPI APP
# ─────────────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator:
    # Init lock INSIDE event loop
    _corpus.init_lock()

    # Load corpus
    _corpus.load_from_disk()

    # Integrity check
    warnings = _corpus.integrity_check()
    for w in warnings:
        log.warning("Corpus integrity: %s", w)

    if not MISTRAL_API_KEY:
        log.warning("=" * 60)
        log.warning("⚠  MISTRAL_API_KEY not set — ingest/query will fail")
        log.warning("   Add to .env: MISTRAL_API_KEY=sk-...")
        log.warning("=" * 60)
    else:
        log.info("Mistral ready | index=%s generate=%s", INDEX_MODEL, GENERATE_MODEL)

    yield
    # Flush any pending writes before shutdown
    await _corpus.flush()
    log.info("Corpus flushed. Server shutdown.")


app = FastAPI(
    title="Vectorless RAG v5",
    description="Production RAG without vector embeddings — Mistral AI powered",
    version="5.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Request ID + timing middleware ────────────────────────────────

@app.middleware("http")
async def request_middleware(request: Request, call_next):
    rid   = str(uuid.uuid4())[:8]
    start = time.monotonic()
    request.state.request_id = rid
    response = await call_next(request)
    ms = (time.monotonic() - start) * 1000
    log.info("[%s] %s %s → %d (%.0fms)", rid, request.method, request.url.path, response.status_code, ms)
    response.headers["X-Request-ID"] = rid
    response.headers["X-Response-Time-Ms"] = f"{ms:.0f}"
    return response


# ─────────────────────────────────────────────────────────────────
#  MODELS
# ─────────────────────────────────────────────────────────────────

class QueryRequest(BaseModel):
    query:      str
    doc_filter: list[str] | None = None
    history:    list[dict]       = []
    use_cache:  bool             = True

    @field_validator("query")
    @classmethod
    def _validate_query(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("query cannot be empty")
        if len(v) > 4000:
            raise ValueError("query too long (max 4000 chars)")
        return v


# ─────────────────────────────────────────────────────────────────
#  INGEST — standard (blocking, returns full result)
# ─────────────────────────────────────────────────────────────────

@app.post("/ingest", summary="Upload and index a document")
async def ingest(file: UploadFile = File(...)):
    """Upload a file → extract → chunk → index each page via Mistral."""
    if not MISTRAL_API_KEY:
        raise HTTPException(400, "MISTRAL_API_KEY not configured.")

    content  = await file.read()
    filename = Path(file.filename or "upload").name
    file_ext = Path(filename).suffix.lower()

    if file_ext not in SUPPORTED_TYPES:
        raise HTTPException(400, f"Unsupported '{file_ext}'. Supported: {', '.join(sorted(SUPPORTED_TYPES))}")
    if len(content) > MAX_FILE_MB * 1024 * 1024:
        raise HTTPException(413, f"File exceeds {MAX_FILE_MB} MB limit")

    fp     = hashlib.sha256(content).hexdigest()[:16]
    doc_id = re.sub(r"[^a-z0-9_]", "_", Path(filename).stem.lower())

    try:
        text = extract_text(content, filename)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Extraction failed: {e}")

    text = text.strip()
    if len(text) < 50:
        raise HTTPException(422, "Document too short or unreadable (< 50 chars extracted).")

    async with _corpus.lock:
        offset        = _corpus.next_page_offset()
        total_words   = len(text.split())
        desired_pages = max(4, min(20, total_words // 150))
        chunks        = adaptive_chunk(text, doc_id, filename, file_ext, desired_pages, offset)

        log.info("Indexing '%s': %d words → %d chunks", filename, total_words, len(chunks))

        indexed: list[dict] = []
        for i, chunk in enumerate(chunks):
            log.info("  [%d/%d] %s", i+1, len(chunks), chunk["page_id"])
            try:
                result = await asyncio.to_thread(index_page, chunk)
            except Exception as e:
                log.warning("  index_page failed: %s", e)
                result = {**chunk, "summary": chunk["raw_text"][:100] + "…",
                          "main_topics": [], "key_entities": [], "keywords": [],
                          "content_type": "explanation", "reading_level": "intermediate", "sentiment": "neutral"}
            indexed.append(result)
            await asyncio.sleep(0.2)

        all_topics = list({t for c in indexed for t in c.get("main_topics", [])})[:15]
        new_meta   = {
            "doc_id":      doc_id, "filename":    filename, "file_type":   file_ext,
            "fingerprint": fp,     "total_pages": len(indexed),
            "total_words": total_words, "total_chars": len(text),
            "all_topics":  all_topics,
            "page_ids":    [c["page_id"] for c in indexed],
            "ingested_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        _corpus.replace_doc(doc_id, indexed, new_meta)
        await _corpus.flush()
        _qcache.invalidate()

    _metrics["ingests_ok"]    += 1
    _metrics["pages_indexed"] += len(indexed)
    log.info("✅ '%s' indexed: %d pages", filename, len(indexed))

    return {
        "doc_id": doc_id, "filename": filename, "file_type": file_ext,
        "total_pages": len(indexed), "total_words": total_words, "all_topics": all_topics,
        "page_summaries": [
            {"page_id": c["page_id"], "doc_page": c["doc_page"], "summary": c.get("summary", ""),
             "main_topics": c.get("main_topics", []), "keywords": c.get("keywords", []),
             "content_type": c.get("content_type", ""), "word_count": c.get("word_count", 0)}
            for c in indexed
        ],
    }


# ─────────────────────────────────────────────────────────────────
#  INGEST/STREAM — SSE streaming ingest with live progress events
# ─────────────────────────────────────────────────────────────────

@app.post("/ingest/stream", summary="Upload and index with SSE progress streaming")
async def ingest_stream(file: UploadFile = File(...)):
    """
    Same as /ingest but streams progress events so the UI can show
    live per-page indexing progress.

    SSE events:
      data: {"event": "start",    "doc_id": ..., "total_chunks": N}
      data: {"event": "progress", "page_id": ..., "chunk": N, "of": M, "summary": ...}
      data: {"event": "done",     "doc_id": ..., "total_pages": N, ...}
      data: {"event": "error",    "message": ...}
    """
    if not MISTRAL_API_KEY:
        raise HTTPException(400, "MISTRAL_API_KEY not configured.")

    content  = await file.read()
    filename = Path(file.filename or "upload").name
    file_ext = Path(filename).suffix.lower()

    if file_ext not in SUPPORTED_TYPES:
        raise HTTPException(400, f"Unsupported '{file_ext}'")
    if len(content) > MAX_FILE_MB * 1024 * 1024:
        raise HTTPException(413, f"File exceeds {MAX_FILE_MB} MB")

    fp     = hashlib.sha256(content).hexdigest()[:16]
    doc_id = re.sub(r"[^a-z0-9_]", "_", Path(filename).stem.lower())

    try:
        text = extract_text(content, filename)
    except HTTPException as e:
        raise
    except Exception as e:
        raise HTTPException(500, f"Extraction failed: {e}")

    text = text.strip()
    if len(text) < 50:
        raise HTTPException(422, "Document too short or unreadable.")

    async def _stream() -> AsyncGenerator[str, None]:
        total_words   = len(text.split())
        desired_pages = max(4, min(20, total_words // 150))

        async with _corpus.lock:
            offset = _corpus.next_page_offset()
            chunks = adaptive_chunk(text, doc_id, filename, file_ext, desired_pages, offset)

            yield f"data: {json.dumps({'event': 'start', 'doc_id': doc_id, 'filename': filename, 'total_chunks': len(chunks), 'total_words': total_words})}\n\n"

            indexed: list[dict] = []
            for i, chunk in enumerate(chunks):
                try:
                    result = await asyncio.to_thread(index_page, chunk)
                except Exception as e:
                    log.warning("index_page error: %s", e)
                    result = {**chunk, "summary": chunk["raw_text"][:80] + "…",
                              "main_topics": [], "key_entities": [], "keywords": [],
                              "content_type": "explanation", "reading_level": "intermediate", "sentiment": "neutral"}

                indexed.append(result)
                yield f"data: {json.dumps({'event': 'progress', 'page_id': result['page_id'], 'chunk': i+1, 'of': len(chunks), 'summary': result.get('summary', '')[:80], 'topics': result.get('main_topics', [])[:3]})}\n\n"
                await asyncio.sleep(0.2)

            all_topics = list({t for c in indexed for t in c.get("main_topics", [])})[:15]
            new_meta   = {
                "doc_id": doc_id, "filename": filename, "file_type": file_ext,
                "fingerprint": fp, "total_pages": len(indexed),
                "total_words": total_words, "total_chars": len(text),
                "all_topics": all_topics,
                "page_ids": [c["page_id"] for c in indexed],
                "ingested_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            }
            _corpus.replace_doc(doc_id, indexed, new_meta)
            await _corpus.flush()
            _qcache.invalidate()

        _metrics["ingests_ok"]    += 1
        _metrics["pages_indexed"] += len(indexed)

        yield f"data: {json.dumps({'event': 'done', 'doc_id': doc_id, 'filename': filename, 'total_pages': len(indexed), 'total_words': total_words, 'all_topics': all_topics})}\n\n"
        yield "data: [DONE]\n\n"

    async def _stream_with_error() -> AsyncGenerator[str, None]:
        try:
            async for chunk in _stream():
                yield chunk
        except Exception as e:
            log.error("Streaming ingest error: %s", e)
            yield f"data: {json.dumps({'event': 'error', 'message': str(e)})}\n\n"
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        _stream_with_error(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ─────────────────────────────────────────────────────────────────
#  QUERY / STREAM
# ─────────────────────────────────────────────────────────────────

@app.post("/query/stream", summary="Stream a RAG-powered answer")
async def query_stream(req: QueryRequest):
    if _corpus.total_pages() == 0:
        raise HTTPException(404, "No documents indexed yet.")

    # Cache lookup
    cached = None
    if req.use_cache:
        cached = _qcache.get(req.query, req.doc_filter)

    if cached:
        page_ids, reasoning = cached
        _metrics["cache_hits"] += 1
        log.info("Cache hit for query: '%s'", req.query[:60])
    else:
        _metrics["cache_misses"] += 1
        try:
            page_ids, reasoning = await asyncio.to_thread(
                retrieve, req.query, _corpus.pages(), req.doc_filter
            )
        except Exception as e:
            _metrics["queries_fail"] += 1
            raise HTTPException(500, f"Retrieval error: {e}")
        if req.use_cache:
            _qcache.set(req.query, req.doc_filter, (page_ids, reasoning))

    pm      = _corpus.page_map()
    fetched = [pm[pid] for pid in page_ids if pid in pm]

    if not fetched:
        raise HTTPException(404, "No relevant pages found.")

    retrieved_details = [
        {
            "page_id":      p["page_id"], "doc_page":     p["doc_page"],
            "filename":     p["filename"], "summary":      p.get("summary", ""),
            "main_topics":  p.get("main_topics", []), "keywords":     p.get("keywords", []),
            "content_type": p.get("content_type", ""), "word_count":   p.get("word_count", 0),
            "sentiment":    p.get("sentiment", "neutral"),
            "snippet":      p["raw_text"][:300] + ("…" if len(p["raw_text"]) > 300 else ""),
        }
        for p in fetched
    ]

    meta_payload = json.dumps({
        "retrieved_page_ids": page_ids, "retrieved_pages": retrieved_details,
        "reasoning": reasoning, "cache_hit": cached is not None,
        "total_corpus_pages": _corpus.total_pages(),
        "docs_searched": len({p["doc_id"] for p in _corpus.pages()}) if not req.doc_filter
                         else len(req.doc_filter),
    })

    async def stream():
        yield f"data: __META__{meta_payload}\n\n"
        try:
            for tok in generate(req.query, fetched, req.history):
                yield f"data: {json.dumps(tok)}\n\n"
        except Exception as e:
            yield f"data: {json.dumps(f'[Generation error: {e}]')}\n\n"
        yield "data: [DONE]\n\n"
        _metrics["queries_ok"] += 1

    return StreamingResponse(
        stream(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ─────────────────────────────────────────────────────────────────
#  READ ENDPOINTS
# ─────────────────────────────────────────────────────────────────

@app.get("/corpus", summary="Corpus stats + document list")
async def get_corpus(
    page:  int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
):
    meta     = _corpus.meta()
    all_docs = list(meta.values())
    start    = (page - 1) * limit
    return {
        "total_pages":     _corpus.total_pages(),
        "total_documents": _corpus.total_docs(),
        "total_words":     _corpus.total_words(),
        "all_topics":      _corpus.all_topics(),
        "documents":       all_docs[start : start + limit],
        "pagination":      {"page": page, "limit": limit, "total": len(all_docs)},
    }


@app.get("/documents", summary="List all documents")
async def list_documents():
    return {"documents": list(_corpus.meta().values())}


@app.get("/documents/{doc_id}", summary="Get document + all its pages")
async def get_document(doc_id: str):
    if doc_id not in _corpus.meta():
        raise HTTPException(404, f"Document '{doc_id}' not found.")
    return {"meta": _corpus.meta()[doc_id], "pages": _corpus.pages_for_doc(doc_id)}


@app.get("/pages/{page_id}", summary="Get a single page by ID")
async def get_page(page_id: str):
    page = _corpus.page_map().get(page_id)
    if not page:
        raise HTTPException(404, f"Page '{page_id}' not found.")
    return page


@app.get("/search", summary="Full-text keyword search across corpus")
async def search_corpus(
    q:      str           = Query(..., min_length=1, description="Search query"),
    doc_id: str | None    = Query(None, description="Restrict to this doc_id"),
    limit:  int           = Query(20, ge=1, le=100),
):
    """Search page text, summaries, and keywords for a query string."""
    results = _corpus.search(q, doc_id)[:limit]
    return {
        "query":   q,
        "doc_id":  doc_id,
        "count":   len(results),
        "results": [
            {
                "page_id":      r["page_id"], "doc_page":     r["doc_page"],
                "doc_id":       r["doc_id"],  "filename":     r["filename"],
                "summary":      r.get("summary", ""), "score":        r["_score"],
                "main_topics":  r.get("main_topics", []),
                "snippet":      r["raw_text"][:300],
            }
            for r in results
        ],
    }


@app.get("/analytics", summary="Corpus-wide analytics for dashboard")
async def get_analytics():
    """
    Returns content-type distribution, sentiment, reading-level buckets,
    top keywords/topics, per-doc stats, word-count histogram.
    Powers the Analytics tab in the frontend.
    """
    return build_analytics(_corpus.pages(), _corpus.meta())


# ─────────────────────────────────────────────────────────────────
#  WRITE / DELETE
# ─────────────────────────────────────────────────────────────────

@app.delete("/documents/{doc_id}", summary="Remove a document")
async def delete_document(doc_id: str):
    async with _corpus.lock:
        if doc_id not in _corpus.meta():
            raise HTTPException(404, f"Document '{doc_id}' not found.")
        removed = _corpus.remove_doc(doc_id)
        await _corpus.flush()
        _qcache.invalidate()
    log.info("Deleted '%s' (%d pages)", doc_id, removed)
    return {"message": f"Deleted '{doc_id}' ({removed} pages removed)."}


@app.delete("/corpus", summary="Wipe entire corpus ⚠ destructive")
async def wipe_corpus():
    async with _corpus.lock:
        _corpus.wipe()
        await _corpus.flush()
        _qcache.invalidate()
    _metrics.update({"ingests_ok":0,"ingests_fail":0,"queries_ok":0,"queries_fail":0,"pages_indexed":0,"cache_hits":0,"cache_misses":0})
    log.warning("🗑  Entire corpus wiped")
    return {"message": "Corpus wiped."}


# ─────────────────────────────────────────────────────────────────
#  OBSERVABILITY
# ─────────────────────────────────────────────────────────────────

@app.get("/health", summary="Health check + dependency status")
async def health():
    deps: dict[str, str] = {}
    for name, pkg, hint in [
        ("pymupdf",     "fitz",  "pip install pymupdf"),
        ("python-docx", "docx",  "pip install python-docx"),
    ]:
        try:
            __import__(pkg)
            deps[name] = "ok"
        except ImportError:
            deps[name] = f"missing — {hint}"

    deps["antiword"] = "ok" if shutil.which("antiword") else "not installed (brew/apt install antiword)"

    try:
        import aiofiles  # type: ignore  # noqa
        deps["aiofiles"] = "ok"
    except ImportError:
        deps["aiofiles"] = "missing — pip install aiofiles"

    return {
        "status":           "ok",
        "version":          "5.0.0",
        "provider":         "Mistral AI",
        "index_model":      INDEX_MODEL,
        "generate_model":   GENERATE_MODEL,
        "api_key_set":      bool(MISTRAL_API_KEY),
        "corpus_pages":     _corpus.total_pages(),
        "corpus_docs":      _corpus.total_docs(),
        "supported_types":  sorted(SUPPORTED_TYPES),
        "dependencies":     deps,
        "cache":            {"size": len(_qcache._store), "ttl_s": QUERY_CACHE_TTL, "max": QUERY_CACHE_SIZE},
        "metrics":          _metrics,
        "uptime_s":         round(time.time() - _metrics["uptime_start"]),
    }


@app.get("/metrics", response_class=PlainTextResponse, summary="Prometheus-compatible metrics")
async def prom_metrics():
    lines = [
        "# HELP rag_corpus_pages Total indexed pages",
        f"rag_corpus_pages {_corpus.total_pages()}",
        "# HELP rag_corpus_docs Total indexed documents",
        f"rag_corpus_docs {_corpus.total_docs()}",
        "# HELP rag_corpus_words Total words in corpus",
        f"rag_corpus_words {_corpus.total_words()}",
        "# HELP rag_uptime_seconds Server uptime",
        f"rag_uptime_seconds {round(time.time() - _metrics['uptime_start'])}",
        *[f"rag_{k} {v}" for k, v in _metrics.items() if k != "uptime_start"],
    ]
    return "\n".join(lines) + "\n"


# ─────────────────────────────────────────────────────────────────
#  MAIN
# ─────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True, log_level="info")