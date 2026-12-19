# Local ingestion

Run from the repository root with Python 3.14. The service reads MONGODB_URI and the existing IDRIVE_* settings from service/.env. Both services use REDIS_URL (default redis://127.0.0.1:6379).

```sh
docker compose up -d redis
python3.14 -m venv service/.envpy
service/.envpy/bin/python -m pip install -r service/requirements.txt
service/.envpy/bin/python -m uvicorn service.main:app --workers 1
```

In another terminal run `pnpm --dir ui install` and `pnpm --dir ui dev`. Check GET /health on port 8000 for MongoDB and Redis connectivity. Each Uvicorn process starts three consumer threads sharing one embedding strategy. Set EMBEDDING_PROVIDER=fastembed for MiniLM (384 dimensions) or EMBEDDING_PROVIDER=gemini for Gemini (1536 dimensions by default). Set EMBEDDING_PROVIDER=ollama to use an Ollama embedding model running over HTTP. The local strategy downloads its model on first startup. Copy .env.example to .env and set the required credentials.

Upload a knowledge file to an agent. Next.js publishes its file ID to rag:ingestion. The service stores chunks in rag_agent.agent_vectors and publishes the completed generation in agent_files. Only new uploads trigger ingestion. Scanned PDFs require a text layer.

The internal retrieve function expects the authenticated session's user ID. It verifies agent ownership and ranks matching vectors in Python. This linear scan suits small collections. Retrieval uses vectors from the selected model and dimensionality. Re-index documents after changing the embedding configuration.

Run the isolation test with `service/.envpy/bin/python -m pip install mongomock` followed by `service/.envpy/bin/python -m unittest service.test_rag`.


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
