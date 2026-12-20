# RAG Agent

This monorepo contains the Next.js application in `ui/` and the Python ingestion API in `service/`. Shared local infrastructure is defined in `compose.yaml`.

See [UI setup](ui/README.md) and [service setup](service/README.md).

Once dependencies and environment files are configured, run `./dev.sh` from the project root to start the UI and API together. Press Ctrl+C to stop both. Start Redis and Qdrant separately if your configuration uses the local services (see the service setup).

## Git workflow

Use `main` as the integration branch. Create feature branches for individual deliverables, push each branch to the remote, and open a pull request for review. Merge dependent features in dependency order.

<img width="2872" height="1622" alt="image" src="https://github.com/user-attachments/assets/ebe8b6ad-cc95-498f-b674-c44106c74966" />


<img width="2894" height="1638" alt="image" src="https://github.com/user-attachments/assets/b5982132-944e-4abf-ace5-58d07bb2d07c" />

<img width="2868" height="1612" alt="image" src="https://github.com/user-attachments/assets/f2c5ab63-fc33-4c63-b5f9-a3920df4e009" />


<img width="2870" height="1624" alt="image" src="https://github.com/user-attachments/assets/0aeaf61f-d980-428a-b618-0c1f9ef6392d" />
