# Vectorless RAG v3 — Production Guide

## Quick start

```bash
# 1. Install
pip install -r requirements.txt

# 2. Configure
echo "MISTRAL_API_KEY=your_key_here" > .env

# 3. Run
python main.py          # → http://localhost:8000

# 4. Frontend (in your React project)
cp App.jsx src/App.jsx
npm run dev             # → http://localhost:5173
```

---

## What was fixed in v3

### Bug: "Only 2 pages for 2 files"

**Root cause:** The v2 chunker used a fixed `PAGE_SIZE_CHARS = 1500`.
A file with 2000 characters of extracted text → `2000 / 1500 = 1.33` → exactly **1 page**.

**v3 fix — Adaptive chunking:**
```python
desired_pages = max(4, min(20, total_words // 150))
target_words  = min(MAX_CHUNK_WORDS, total_words // desired_pages)
```
A 300-word doc now targets `max(4, 300//150) = 4` pages of ~75 words each.
A 3000-word doc targets `max(4, 3000//150) = 20` pages of ~150 words each.

**Also fixed:**
- Sentence-aware splitting — no mid-sentence cuts that confuse the indexer
- Overlap: last 2 sentences carried into next chunk for context continuity
- Tiny trailing chunks (< 60 words) merged into previous chunk

### Bug: "Can only ask from one document"

**Root cause:** v2 stored a separate `{doc_id}.json` file per document.
The query endpoint required a specific `doc_id` — cross-document search was impossible.

**v3 fix — Unified corpus:**
- All pages from all documents stored in a single `data/corpus_index.json`
- Each page tagged with `doc_id`, `filename`, `file_type`
- `/query/stream` searches ALL pages by default
- Pass `doc_filter: ["my_doc"]` to restrict to specific documents

### New: Page Explorer
- Click "browse all pages ↗" in the sidebar to open a full-screen drawer
- Filter by document, search by text/topic
- Every page card shows: chunk ID, content type, summary, topics, keywords, and **full raw text**
- Pages retrieved in a query are highlighted when you click "view ↗" on the retrieval trace

### New: Production hardening
- Rate-limit retry with exponential backoff on Mistral 429s
- Input validation on QueryRequest
- Duplicate detection: re-uploading same file replaces old pages (SHA-256 fingerprint)
- `desired_pages` capped at 20 to prevent runaway API costs
- All errors return structured HTTP responses, not 500s

---

## Chunking parameters

Edit at the top of `main.py`:

```python
TARGET_CHUNK_WORDS  = 200    # target words per chunk
MIN_CHUNK_WORDS     = 60     # never produce smaller chunks
MAX_CHUNK_WORDS     = 350    # force-split if exceeded
OVERLAP_SENTENCES   = 2      # sentences carried into next chunk
MAX_PAGES_RETRIEVE  = 5      # pages selected per query
```

For large technical docs (papers, manuals): increase `TARGET_CHUNK_WORDS` to 300.
For short dense docs (legal, financial): decrease to 120.

---

## API reference

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/ingest` | Upload file → adaptive chunk → Mistral index |
| `POST` | `/query/stream` | SSE: retrieve + stream answer across all docs |
| `GET`  | `/corpus` | Stats: total pages, docs, words, topics |
| `GET`  | `/documents` | List all indexed docs with metadata |
| `GET`  | `/documents/{doc_id}` | Full doc: metadata + all pages with raw text |
| `GET`  | `/pages/{page_id}` | Single page by global ID |
| `DELETE` | `/documents/{doc_id}` | Remove doc from corpus |
| `GET`  | `/health` | Status, model, API key check |

### QueryRequest body
```json
{
  "query":      "What is the main argument?",
  "doc_filter": null,        // null = search all docs; ["doc_id"] = restrict
  "history":    []           // prior [{role, content}] for multi-turn
}
```

---

## Making it production-ready

### 1. Persistence
The corpus is stored in `data/corpus_index.json` and `data/corpus_meta.json`.
For production, replace with:
- **SQLite** via `aiosqlite` — simple, zero infra
- **PostgreSQL** with `asyncpg` — for multi-user, concurrent writes
- Keep raw text in the DB, not on disk, for atomic transactions

### 2. Auth
Add `python-jose` + `passlib` for JWT auth:
```python
from fastapi.security import OAuth2PasswordBearer
```
Gate `/ingest` and `/query/stream` behind user tokens.

### 3. Rate limiting
Add `slowapi` to limit ingest/query per IP:
```python
from slowapi import Limiter
limiter = Limiter(key_func=get_remote_address)
@app.post("/ingest")
@limiter.limit("10/minute")
```

### 4. Background indexing
For large files, move indexing to a task queue (Celery + Redis or `arq`):
- `/ingest` returns a `task_id` immediately
- Client polls `/tasks/{task_id}` for status
- Prevents HTTP timeout on large PDFs

### 5. Caching
Cache retrieval results for identical queries:
```python
from functools import lru_cache
# or Redis for multi-instance
```

### 6. Observability
Log every query + retrieved pages to a JSONL file for debugging:
```python
with open("logs/queries.jsonl", "a") as f:
    f.write(json.dumps({"query": q, "pages": page_ids, "ts": time.time()}) + "\n")
```

### 7. Docker
```dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

---

## Supported file types

| Ext | Library | Notes |
|-----|---------|-------|
| `.pdf` | PyMuPDF | Best for layout-heavy docs |
| `.docx` | python-docx | Paragraphs + tables |
| `.txt` | built-in | Raw UTF-8 |
| `.md` | built-in | Strips markdown syntax |
| `.csv` | built-in | Rows → natural language sentences |