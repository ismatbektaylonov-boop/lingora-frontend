# Lingora frontend

Next.js App Router scaffold with TypeScript, Tailwind CSS, and ESLint. Application routes will be added separately.

## Run locally

Use Node.js 22.12 or newer on the Node 22 line, or a supported newer LTS release.

```sh
npx --yes npm@11 ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to check the scaffold. App Router files live under `src/app`, and `@/*` resolves to `src/*`.

## Existing components

The scene catalog, sign-in form, learner shell, lesson player, and progress view are preserved as reusable components under `src/features` and `src/components`. The root route renders only the scaffold. The API client and its tests are under `src/api`.

When wiring the learner routes, copy `.env.example` to `.env.local` and configure `NEXT_PUBLIC_API_BASE_URL`. That value is public and available in the browser. The default is `http://localhost:4000/api/v1`. Include the exact frontend origin, `http://localhost:3000` by default, in the backend CORS allowlist. Use `localhost` consistently for frontend and API during local development so the browser can send the same-site refresh cookie.

The API client keeps access tokens in memory and uses the backend’s HttpOnly refresh cookie. A stale lesson version prompts a reload, and an uncertain answer submission stays visible for the learner to review. The player uses the published YouTube identifier and clip timestamps. YouTube may restrict some embeds.

## Verification

```sh
npm run lint
npm test
npm run build
npm start
```

Stop the development server before running `npm start` because both commands use port 3000.
