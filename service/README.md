# Local ingestion

Run from the repository root with Python 3.14. The service reads MONGODB_URI and the existing IDRIVE_* settings from service/.env. Both services use REDIS_URL (default redis://127.0.0.1:6379).

```sh
docker compose up -d redis
python3.14 -m venv service/.envpy
service/.envpy/bin/python -m pip install -r service/requirements.txt
service/.envpy/bin/python -m uvicorn service.main:app --workers 1
```

In another terminal run `pnpm --dir ui install` and `pnpm --dir ui dev`. Check GET /health on port 8000 for MongoDB and Redis connectivity. Each Uvicorn process starts three consumer threads sharing one embedding strategy. Set EMBEDDING_PROVIDER=local for MiniLM (384 dimensions) or EMBEDDING_PROVIDER=gemini for Gemini (1536 dimensions by default). The local strategy downloads its model on first startup. Copy .env.example to .env and set the required credentials.

Upload a knowledge file to an agent. Next.js publishes its file ID to rag:ingestion. The service stores chunks in rag_agent.agent_vectors and publishes the completed generation in agent_files. Only new uploads trigger ingestion. Scanned PDFs require a text layer.

The internal retrieve function expects the authenticated session's user ID. It verifies agent ownership and ranks matching vectors in Python. This linear scan suits small collections. Retrieval uses vectors from the selected model and dimensionality. Re-index documents after changing the embedding configuration.

Run the isolation test with `service/.envpy/bin/python -m pip install mongomock` followed by `service/.envpy/bin/python -m unittest service.test_rag`.
