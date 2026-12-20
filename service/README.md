# Local ingestion

Run from the repository root with Python 3.14. The service reads the MongoDB, IDrive, embedding and Qdrant settings from service/.env. Both services use REDIS_URL (default redis://127.0.0.1:6379).

The default local setup runs Qdrant in Docker. Its named `qdrant` volume persists vectors and chunk payloads at `/qdrant/storage` inside the container. Docker retains the volume when the container stops or is recreated. For a Compose project, Docker prefixes the volume name with the project name. You can inspect it with `docker volume ls`. To run Qdrant without Compose, use `docker run -d --name rag-qdrant -p 127.0.0.1:6333:6333 -v rag_qdrant:/qdrant/storage qdrant/qdrant:v1.20.4` after starting your Docker daemon.

```dotenv
TEXT_PARSER_PROVIDER=docling
VECTOR_DB_PROVIDER=qdrant
VECTOR_DB_URL=http://127.0.0.1:6333
VECTOR_DB_API_KEY=
VECTOR_DB_COLLECTION_PREFIX=rag_agent
```

A hosted Qdrant instance can use the same configuration variables by providing its HTTPS cluster URL and database API key. The API key needs collection creation, indexing, query and deletion permissions.

```sh
docker compose up -d redis qdrant
python3.14 -m venv service/.envpy
service/.envpy/bin/python -m pip install -r service/requirements.txt
service/.envpy/bin/python -m uvicorn service.main:app --workers 1
```

In another terminal run `pnpm --dir ui install` and `pnpm --dir ui dev`. Check GET /health on port 8000 for MongoDB, Redis and Qdrant connectivity. Each Uvicorn process starts three ingestion consumer threads sharing one embedding strategy, one document deletion worker, and one vector cleanup worker. Set EMBEDDING_PROVIDER=fastembed for MiniLM (384 dimensions) or EMBEDDING_PROVIDER=gemini for Gemini (1536 dimensions by default). Set EMBEDDING_PROVIDER=ollama to use an Ollama embedding model running over HTTP. The local strategy downloads its model on first startup. Copy .env.example to .env and set the required credentials.

## Ingestion and retrieval

1. Next.js uploads a knowledge file to IDrive E2, creates the MongoDB file record, and publishes its ID to the Redis stream.
2. A Python worker claims the file, downloads it and uses the text parser selected by `TEXT_PARSER_PROVIDER`. Docling handles PDF (including OCR), DOCX and Markdown. TXT uses UTF-8 decoding. Docling downloads layout and OCR models on the first applicable conversion.
3. LlamaIndex creates a document and runs the agent's selected chunking transformation (fixed, sentence, or paragraph) to produce nodes. Each node carries its source file, owner, agent and ingestion generation.
4. The existing embedding strategy embeds each batch. Qdrant stores dense embeddings, FastEmbed BM25 sparse vectors and the node payload. It creates a separate collection for each embedding model and dimension combination. The first BM25 use downloads its tokenizer files.
5. MongoDB marks the file completed only after Qdrant confirms storage. Cleanup jobs remove failed-generation vectors. A deleted document remains marked as deleting while the worker removes its Redis messages (including pending messages), IDrive object, Qdrant points and MongoDB metadata, retrying after outages. The UI reports status and chunk count from MongoDB.

Deleting a file marks its MongoDB record as deleting, publishes its ID to the `rag:deletions` Redis stream, and returns HTTP 202. A dedicated worker consumes that stream in the `document-deletions` consumer group. MongoDB retains requests if Redis is unavailable or the service is stopped; the worker periodically republishes eligible records and reclaims abandoned stream messages. It waits for active ingestion claims and outstanding upload URLs before removing data, and retries failed deletions. Vector cleanup runs on a separate worker. Run one Uvicorn process: each process starts its own deletion worker, and concurrent deletion workers are not coordinated by a per-file deletion lease.

The service uses Loguru to write its current-run activity to its terminal and to `service/logs/service-<pid>.log` (for example, monitor it with `tail -f service/logs/service-*.log`). Logs include HTTP status, worker pickup, ingestion stages, deletion and recovery. Document content, credentials and exception details are omitted. The file is removed on normal shutdown, including startup failure; after an uncatchable termination, the next startup removes files for processes that no longer exist. Logs do not survive service restarts.

The UI server uses Pino and pino-pretty for terminal output and stores structured current-run logs in `ui/logs/ui-<pid>.log`. Its log file is removed on normal process exit; abandoned files are removed on a later startup once their processes are gone.

Retrieval checks agent ownership before search and filters Qdrant results by owner, agent and completed generation. Vector mode searches dense embeddings. Hybrid mode runs dense and BM25 sparse searches and fuses ranks with RRF. Both honor the agent's Top K setting. Existing MongoDB chunks can still be retrieved through the compatibility strategy; new uploads use Qdrant by default. Re-upload files to reparse them with Docling or re-index them after changing the embedding model.

The strategy factories also accept `TEXT_PARSER_PROVIDER=plain` (TXT and Markdown) or `legacy` (the previous parser), and `VECTOR_DB_PROVIDER=mongo` for the previous vector store.

Run the service tests (including an in-memory Qdrant test) with `service/.envpy/bin/python -m pip install mongomock` followed by `service/.envpy/bin/python -m unittest discover -s service/tests`. Run the UI's token chart tests with `node --test ui/tests/usageBuckets.test.mjs`.


## Ollama embeddings

Start Ollama and download an embedding model.

```sh
ollama serve
```

In another terminal, run `ollama pull embeddinggemma`. Set these variables in `service/.env` and restart FastAPI.

```dotenv
EMBEDDING_PROVIDER=ollama
EMBEDDING_MODEL=embeddinggemma
EMBEDDING_DIMENSIONS=768
EMBEDDING_API_KEY=
EMBEDDING_BASE_URL=http://127.0.0.1:11434
```

The service sends document batches and retrieval queries to `/api/embed`. For other models, set the model name and a supported output dimension. If the API runs inside Docker Desktop, use `http://host.docker.internal:11434` for a host Ollama instance that accepts connections from the container. Existing vectors must be re-indexed for the selected model.


## Embedding configuration

All providers use the same environment variable names. For example, Gemini uses:

```dotenv
EMBEDDING_PROVIDER=gemini
EMBEDDING_MODEL=gemini-embedding-2
EMBEDDING_DIMENSIONS=1536
EMBEDDING_API_KEY=your-key
EMBEDDING_BASE_URL=
```

FastEmbed uses the configured local model and its native dimensions. The base URL is used by Ollama, and the API key is used by Gemini. Restart the service after changing these values. Existing provider-specific environment variables should be migrated to the generic names above. The provider value `local` also selects FastEmbed.

## Chat and Firestore

Open `/chat` in the existing Next.js application. Chat and management share the same JWT login cookie. FastAPI validates that JWT and checks the MongoDB owner of every conversation and agent.

Configure Firestore in Native mode in a Google Cloud project and give the backend's service identity Firestore document read/write access. The backend uses Application Default Credentials. Set the following in `service/.env`:

```dotenv
GOOGLE_CLOUD_PROJECT=your-project-id
# Set only if using a credential file instead of existing ADC:
# GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/service-account.json
# Local testing with a running emulator:
# FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
```

For local development, FastAPI reads `JWT_SECRET` and `MODEL_ENCRYPTION_KEY` from `ui/.env` if they are missing in the service environment. In deployment, set these to the same values used by Next.js. The encryption key must match the key used to encrypt saved model credentials.

The model tool supports OpenAI-compatible streaming APIs for OpenAI, OpenRouter, Groq, Gemini, Ollama, and custom providers. For custom endpoints, use the API base URL (including `/v1` where required) or the full `/chat/completions` endpoint. Configure agent instructions and retrieval settings in the management interface.

The workflow class is independent of HTTP and Firestore. It exposes one knowledge-base search tool to the configured model. The model may answer general conversation directly or request a search; the backend runs the existing vector/hybrid pipeline and returns numbered source excerpts for the final answer. The UI displays source excerpts and authenticated document downloads. The selected model and endpoint must support Chat Completions streamed function calls and tool-result messages; compatibility varies by provider and model. Unsupported configurations fail the turn and can be retried after changing the model. The first model response is buffered until the tool decision is complete; the answer after a search streams normally.

Built-in model prompts and the knowledge-base tool description are defined in `service/prompt.py`. Agent-specific instructions remain configurable in the UI and are combined with the built-in chat instructions at runtime.

Each agent's Model & instructions settings control how many previous completed user and assistant messages (0–40) are sent as context. The latest user question is always included; existing agents default to 40 previous messages. Source excerpts from earlier turns are not included in history, so knowledge-dependent follow-ups search again.

Firestore stores `conversations/{conversationId}` with the owner, agent, title and timestamps, and a `messages` subcollection containing user and assistant messages, status, source citations, and timestamps. HTTP POST reserves a turn transactionally before starting generation. Partial responses are written at most several times per second. Snapshot listeners forward the current message state via SSE. A reconnect receives the current persisted state. The browser can retry a failed answer or an interrupted generation after its five-minute lease expires. Retries reuse the original user message ID and a fresh generation attempt prevents an older worker from overwriting the result.

Chat history is paginated in Firestore: the newest page contains at most 100 user messages and their assistant responses, with a bounded live snapshot listener. Older and newer page controls replace the displayed page rather than accumulating all history in the browser. The newest page is live; return to it to send messages or retry a response.

The first user message supplies the initial chat title. After the second assistant answer completes, the backend attempts one short background model request to generate a title from the first two exchanges. A failed attempt leaves the existing title in place. Users can rename chats manually, and a manual title is never overwritten by automatic naming. The active chat's title is delivered through its live snapshot stream.

Chat model usage is stored separately in the MongoDB `model_usage` collection, one record per model request, with UTC timestamp, user, agent, provider, model, request stage, completion status and provider-reported input, output and total tokens. The dashboard displays paginated records, aggregates by model and charts usage by hour, day, week or month in UTC. A search-backed answer normally generates two model requests. Missing provider usage is marked unavailable instead of estimated; historical chats and embedding requests are not included. Usage records remain when a chat is deleted.
