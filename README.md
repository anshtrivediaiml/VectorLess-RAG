# Vectorless RAG v5 — Production Engine

A highly optimized Retrieval-Augmented Generation system that uses **Mistral AI's language reasoning and JSON mode** to index and retrieve documents, completely eliminating the need for vector databases or cosine similarity embeddings.

## v5 Architecture Upgrades
- **In-Memory Corpus Cache:** Zero disk-read latency per query with thread-safe `asyncio.Lock` state management.
- **SSE Streaming Ingest:** The `/ingest/stream` endpoint provides real-time per-chunk progress updates to the UI, preventing browser timeouts on massive documents.
- **Analytics Dashboard:** Real-time metrics on content type, reading level, and sentiment distribution across the corpus (`/analytics`).
- **Full-Text Keyword Search:** Immediate O(N) fallback keyword searching to supplement LLM retrieval without vector overlap (`/search`).
- **LRU Query Caching:** Instant cache hits on identical queries with configurable TTL parameters.
- **Deep Slate Redesign:** A sleek new React frontend packed with micro-animations, global keyboard shortcuts, and tabbed navigation.

---

## Quick start

```bash
# 1. Install Dependencies
pip install -r requirements.txt
 
 or 

uv init
uv add -r requirements.txt

# 2. Configure Mistral AI
echo "MISTRAL_API_KEY=your_key_here" > .env

# 3. Start the Backend
python main.py

# 4. Start the Frontend (in a separate terminal)
cd frontend
npm install
npm run dev
```

---

## Core Mechanics

### Adaptive Chunking
Unlike naive algorithms that chop pages exactly at 1,500 characters midway through a sentence, this chunker natively parses sentence boundaries and scales target lengths dynamically to the document size.
- A 300-word legal memo yields 4 small ~75-word chunks for highly dense fact retrieval.
- A 3,000-word software manual yields 20 larger ~150-word chunks.

### Vectorless Retrieval
All traditional embeddings are replaced. Documents are broken into chunks, summarized via Mistral's JSON mode (which captures reading level, sentiment, main topics, and entities), and compacted into a single JSON dictionary (`corpus_index.json`). 

When a user submits a query, Mistral is passed the compact index and uses pure LLM intelligence to evaluate exactly which `page_ids` hold the answer. 

---

## Supported File Types

| Extension | Extraction Strategy | Notes |
|-----------|---------------------|-------|
| `.pdf`    | PyMuPDF / `fitz`    | High-quality text extraction from layouts |
| `.docx`   | `python-docx`       | Retains heading structures and merges tables |
| `.doc`    | `antiword` + scrub  | Native python binary scrub fallback provided |
| `.csv`    | Built-in            | Transforms rows into parseable language blocks |
| `.md`     | Built-in            | Strips syntax markers for clean indexing |
| `.txt`    | Built-in            | Direct ingestion |

---

## API Reference

The backend defines a robust set of REST and Server-Sent Event endpoints.

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/ingest` | Legacy blocking document ingestion |
| `POST` | `/ingest/stream` | **SSE** Live indexing progress streaming |
| `POST` | `/query/stream`  | **SSE** Streams generated answers and trace meta |
| `GET`  | `/corpus`        | Paginated corpus documents |
| `GET`  | `/search`        | Global keyword search scoring |
| `GET`  | `/analytics`     | Word count, sentiment, & topics analytics |
| `GET`  | `/health`        | Systems, cache, and API dependency telemetry |
| `GET`  | `/metrics`       | Prometheus-compatible metric logs |
| `DELETE`| `/documents/{id}`| Removes the specified document and re-syncs cache |
| `DELETE`| `/corpus`        | Safely wipes all local storage and cache memory |

---

## Environment Variables

Modify these directly or explicitly define them in your `.env`:
```bash
MISTRAL_API_KEY="your_api_key_here"
INDEX_MODEL="mistral-small-latest"
GENERATE_MODEL="mistral-small-latest"

TARGET_CHUNK_WORDS="200"
MIN_CHUNK_WORDS="60"
MAX_CHUNK_WORDS="350"
OVERLAP_SENTENCES="2"
MAX_PAGES_RETRIEVE="6"

QUERY_CACHE_TTL_S="120"
MAX_FILE_MB="50"
```