# RAG Agent

This monorepo contains the Next.js application in `ui/` and the Python ingestion API in `service/`. Shared local infrastructure is defined in `compose.yaml`.

See [UI setup](ui/README.md) and [service setup](service/README.md).

Once dependencies and environment files are configured, run `./dev.sh` from the project root to start the UI and API together. Press Ctrl+C to stop both. Start Redis and Qdrant separately if your configuration uses the local services (see the service setup).

## Git workflow

Use `main` as the integration branch. Create feature branches for individual deliverables, push each branch to the remote, and open a pull request for review. Merge dependent features in dependency order.
