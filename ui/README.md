This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Model configurations

Open **Settings → Models** to save a reusable model configuration, then select it when creating an agent. OpenRouter, Groq, Gemini, OpenAI, Ollama, and custom providers are available. The dedicated chat workspace uses these configurations for routing and generating responses.

To store API keys, set a persistent, unique 32-byte encryption key as 64 hexadecimal characters in `ui/.env` (or your deployment's environment):

```sh
MODEL_ENCRYPTION_KEY=<64 hexadecimal characters>
```

For a new installation, generate a value with `openssl rand -hex 32` and keep it private. Restart the server after setting it. Back it up securely: changing or losing it makes existing saved API keys unreadable. API keys are encrypted before storage and are never returned by the model configuration API. Local providers can be configured without an API key or encryption key.

## Chat workspace

Open `/chat` directly or select **Chat** in the management navigation. Both use the same HTTP-only `token` cookie and login/logout routes. The frontend forwards authenticated chat requests to FastAPI using `CHAT_SERVICE_URL` (default `http://127.0.0.1:8000`). Keep both interfaces on the same origin to share the session. See `service/README.md` for Firestore configuration.
