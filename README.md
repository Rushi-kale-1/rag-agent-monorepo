# RAG Agent

This monorepo contains the Next.js application in `ui/` and the Python ingestion API in `service/`. Shared local infrastructure is defined in `compose.yaml`.

See [UI setup](ui/README.md) and [service setup](service/README.md).

## Git workflow

Use `main` as the integration branch. Create feature branches for individual deliverables, push each branch to the remote, and open a pull request for review. Merge dependent features in dependency order.
