# Lingora frontend

React and TypeScript learner app for the Lingora backend. Browse published scenes, sign in to hear and transcribe a clip, and follow your progress across scenes.

## Run locally

Use Node.js 22.12 or newer on the Node 22 line, or a supported newer LTS release.

```sh
npx --yes npm@11 ci
cp .env.example .env
npm run dev
```

The app defaults to `http://localhost:5173` and calls the backend at `http://localhost:4000/api/v1`. Set `VITE_API_BASE_URL` before building to select another API. Start the backend with a transaction-capable MongoDB instance and include the exact frontend origin in its CORS allowlist. Use `localhost` consistently for frontend and API during local development so the browser can send the same-site refresh cookie.

Open **Scene library**, select a published scene, and sign in or create a learner account. Use content you are authorized to embed. The player uses the published YouTube ID and clip timestamps. YouTube may limit access to individual embeds.

## Session and submissions

Access tokens live in memory. The backend’s HttpOnly cookie restores the session through its refresh endpoint. Concurrent requests in the same tab share one refresh, and tabs coordinate through browser Web Locks where available. Production frontend and API origins should use HTTPS on the same site, as described in the backend’s CORS and cookie configuration.

Answer checks send the current lesson version and one transcription. A stale version prompts a lesson reload. An uncertain response is surfaced without replaying the answer, since a repeated submission can create an extra attempt. Progress comes from the server after each confirmed answer. Direct links to `/lesson/:slug` and `/progress` require the static host to serve `index.html` for frontend routes.

## Verify

```sh
npm run build
npm test
```
