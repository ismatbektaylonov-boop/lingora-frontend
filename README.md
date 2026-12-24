# Lingora frontend

Lingora’s learner frontend uses the Next.js App Router with TypeScript, Tailwind CSS, and ESLint.

## Run locally

Use Node.js 22.12 or newer on the Node 22 line, or a supported newer LTS release.

```sh
npx --yes npm@11 ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to browse the scene library. App Router files live under `src/app`, and `@/*` resolves to `src/*`.

## Learner routes

| Route | Purpose |
| --- | --- |
| `/` | Redirects to the scene library |
| `/scenes` | Browse and search published scenes |
| `/sign-in` | Sign in or create a learner account |
| `/lesson/[slug]` | Practice a published scene and submit answers |
| `/progress` | Review saved practice and resume lessons |

Lessons and progress require a learner session. After signing in, learners return to the lesson or progress page they requested.

## Content admin

Sign in with an existing administrator account and open [the content dashboard](http://localhost:3000/admin). Manage languages and their difficulty levels, categories, and scenes. Open a draft scene to add, edit, delete, or renumber its dialogues. The scene screen also supports publishing, unpublishing, archiving, and restoring scenes.

Scenes and dialogues can be edited in draft. Publishing requires confirmed usage rights and valid dialogues in chronological order. The backend checks administrator permissions and content rules for every admin request.

## API configuration

Copy `.env.example` to `.env.local` and configure `NEXT_PUBLIC_API_BASE_URL`. That value is public and available in the browser. The default is `http://localhost:4000/api/v1`. Include the exact frontend origin, `http://localhost:3000` by default, in the backend CORS allowlist. Use `localhost` consistently for frontend and API during local development so the browser can send the same-site refresh cookie.

The API client keeps access tokens in memory and uses the backend’s HttpOnly refresh cookie. A stale lesson version prompts a reload, and an uncertain answer submission stays visible for the learner to review. The player uses the published YouTube identifier and clip timestamps. YouTube may restrict some embeds.

## UI color system

The shared theme in `src/app/globals.css` applies to all routes. Use Soft White for canvas and surfaces, Deep Navy for text and primary actions, Aqua Splash for secondary actions and selection, and Terracotta for occasional featured actions and achievements.

Components can use semantic CSS variables such as `--surface`, `--ink`, and `--highlight`, or Tailwind utilities such as `bg-surface`, `text-ink`, and `bg-highlight`. For a filled Terracotta action, pair `bg-feature` with `text-on-primary`. Pair Aqua Splash with Deep Navy text.

## Verification

```sh
npm run lint
npm test
npm run build
npm start
```

Stop the development server before running `npm start` because both commands use port 3000.

## Learning workflow

- In **Scene library**, browse the public catalog by language, category, difficulty, title, or popularity. **Continue learning** uses progress for the signed-in account.
- In a lesson, open **Practice settings** to choose Easy, Normal, or Hard, a playback speed, automatic replay, and a preferred translation language. Browser settings remain local to that browser. Saved exercise progress follows the account.
- Open the dialogue navigator to jump to a specific exercise. **Restart** returns to dialogue one and keeps completed exercises. Reopen a lesson from **My progress** to resume at the first unanswered dialogue.
- In the admin scene editor, use **Import transcript** to preview authorized JSON, SRT, or WebVTT. Confirm only after reviewing the proposed dialogue count, timestamps, and warnings. Existing dialogue IDs are kept when the original text and timing match.
- Signed-in learners can use the heart on a scene card to save it. Open **Favorites** from the Scene Library to revisit or remove saved scenes.

## Content ingestion and review

In **Admin → Scenes**, create a draft or open **Batch candidate intake**. Paste up to 50 YouTube URLs or IDs. Supply the shared language, category, level and a fallback title and range for manual intake. Review each draft individually. The readiness filter shows which drafts have a current publication review.

Use **Check YouTube metadata** to inspect technical status, duration, channel, license and caption availability. The frontend uses the same backend API base URL as the rest of the app. Configure `YOUTUBE_DATA_API_KEY` and optional `TRANSCRIPTION_EXECUTABLE` on the backend only. The frontend has no YouTube Data API key.

Record embedding, transcript and translation permission separately. Upload or paste an authorized SRT, VTT or JSON transcript, preview it, then confirm that you reviewed it. Optional local transcription queues an administrator-authorized upload of up to 8 MiB and sends the result through the same preview.

The dialogue timeline shows video time and scene-relative time. Use **Seek**, **Set Start**, **Set End** and **Preview** to check timing. Review uncovered intervals against the audio and keep intentional silence. Split and merge require explicit dialogue text and a fresh review of hints and translations.

Save the publication review after completing your edits, then publish explicitly. Editing a draft after its review invalidates publication readiness.
